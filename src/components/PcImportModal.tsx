import React, { useRef, useState } from 'react';
import { Download, FileJson, Upload, X } from 'lucide-react';
import { SAMPLE_PC_CONFIG } from '../data/presets';
import { useI18n } from '../i18n/I18nContext';
import { ParsedPcResult } from '../types/tuning';
import { parseBeamNgPcJson } from '../utils/pcParser';

interface PcImportModalProps {
  onClose: () => void;
  onApply: (result: ParsedPcResult) => void;
}

export function PcImportModal({ onClose, onApply }: PcImportModalProps) {
  const { t } = useI18n();
  const [dragOver, setDragOver] = useState(false);
  const [parsed, setParsed] = useState<ParsedPcResult | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const handleFile = async (file: File) => {
    const text = await file.text();
    setParsed(parseBeamNgPcJson(text, file.name));
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void handleFile(file);
  };

  const handleDownloadSample = () => {
    const blob = new Blob([JSON.stringify(SAMPLE_PC_CONFIG, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'sunburst_rls_sample.pc';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleLoadSample = () => {
    setParsed(
      parseBeamNgPcJson(
        JSON.stringify(SAMPLE_PC_CONFIG, null, 2),
        'sunburst_rls_sample.pc'
      )
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={t.importModal.title}
    >
      <div className="cockpit-card w-full max-w-2xl max-h-[90vh] flex flex-col shadow-2xl">
        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-zinc-800/90 bg-[#101013]">
          <div className="flex items-center gap-2">
            <FileJson className="w-5 h-5 text-orange-400" />
            <h2 className="font-display font-bold text-lg text-zinc-100">
              {t.importModal.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.importModal.closeAria}
            className="text-zinc-400 hover:text-white p-1 rounded cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={handleDrop}
            className={`border border-dashed rounded-md p-6 text-center transition-colors ${
              dragOver
                ? 'border-orange-500 bg-orange-500/10'
                : 'border-zinc-600 bg-[#18181b]'
            }`}
          >
            <input
              ref={fileRef}
              type="file"
              accept=".pc,.json,application/json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleFile(file);
              }}
            />
            <Upload className="w-7 h-7 text-zinc-400 mx-auto mb-2" />
            <p className="text-sm text-zinc-200">
              {t.importModal.dropPrefix}
              <span className="font-mono text-orange-400">.pc</span>
              {t.importModal.dropMiddle}
              <code className="text-xs font-mono text-zinc-400">vehicles/&lt;car&gt;/</code>
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="px-4 py-2 text-xs font-semibold rounded bg-orange-500 text-[#18181b] hover:bg-orange-400 cursor-pointer"
              >
                {t.importModal.pickFile}
              </button>
              <button
                type="button"
                onClick={handleLoadSample}
                className="px-3.5 py-2 text-xs font-medium rounded border border-zinc-600 text-zinc-200 hover:border-zinc-400 cursor-pointer"
              >
                {t.importModal.loadSample}
              </button>
              <button
                type="button"
                onClick={handleDownloadSample}
                className="inline-flex items-center gap-1 px-3 py-2 text-xs text-zinc-300 hover:text-white cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                {t.importModal.downloadSample}
              </button>
            </div>
          </div>

          {parsed && !parsed.success && (
            <div className="text-xs text-red-300 bg-red-500/10 border border-red-500/50 rounded p-3">
              {parsed.error}
            </div>
          )}

          {parsed && parsed.success && (
            <div className="cockpit-well overflow-hidden">
              <div className="px-4 py-2.5 border-b border-zinc-700 flex items-center justify-between text-xs">
                <span className="text-emerald-400 font-medium">
                  {t.importModal.varsRead(parsed.fileName, parsed.matchedFields.length)}
                </span>
                {parsed.modelName && (
                  <span className="font-mono text-zinc-400">
                    model: {parsed.modelName}
                  </span>
                )}
              </div>
              <div className="max-h-52 overflow-y-auto divide-y divide-zinc-800 text-xs">
                {parsed.matchedFields.map((f) => (
                  <div key={f.rawKey} className="px-4 py-2 flex items-center justify-between gap-2">
                    <span className="text-zinc-200">{f.label}</span>
                    <div className="font-mono tabular-nums flex items-center gap-3">
                      <span className="text-zinc-500 hidden sm:inline">{f.rawKey}</span>
                      <span className="text-orange-400 font-medium">{f.mappedValue}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-zinc-700 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium rounded border border-zinc-600 text-zinc-200 hover:border-zinc-400 cursor-pointer"
          >
            {t.importModal.cancel}
          </button>
          <button
            type="button"
            disabled={!parsed?.success}
            onClick={() => parsed && onApply(parsed)}
            className="px-4 py-2 text-xs font-semibold rounded bg-orange-500 text-[#18181b] hover:bg-orange-400 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          >
            {t.importModal.apply}
          </button>
        </div>
      </div>
    </div>
  );
}
