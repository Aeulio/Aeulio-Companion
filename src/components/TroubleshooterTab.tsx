import { useState } from 'react';
import { CheckSquare, Square, Stethoscope } from 'lucide-react';
import { useI18n } from '../i18n/I18nContext';
import { PartialTuningPatch, VehicleSetup } from '../types/tuning';
import { getTroubleshootSymptoms } from '../utils/troubleshooter';

interface TroubleshooterTabProps {
  setup: VehicleSetup;
  onApplyPatch: (patch: PartialTuningPatch, label: string) => void;
}

export function TroubleshooterTab({
  setup,
  onApplyPatch,
}: TroubleshooterTabProps) {
  const { lang } = useI18n();
  const en = lang === 'en';
  const symptoms = getTroubleshootSymptoms(lang);

  const defaultSym =
    symptoms.find((s) => s.commonGoals.includes(setup.goal))?.id ??
    symptoms[0].id;
  const [selectedId, setSelectedId] = useState(defaultSym);
  const [checkedSteps, setCheckedSteps] = useState<Record<string, boolean>>({});

  const active =
    symptoms.find((s) => s.id === selectedId) ?? symptoms[0];

  const toggleCheck = (key: string) => {
    setCheckedSteps((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <div className="space-y-6">
      <div className="pb-4 border-b border-zinc-800">
        <h2 className="font-display text-xl font-bold text-zinc-50">
          {en ? 'Handling Troubleshooter' : 'Diagnosa Keluhan Handling'}
        </h2>
        <p className="text-xs text-zinc-400 mt-0.5">
          {en
            ? 'Pick what you feel in BeamNG to get a step-by-step fix checklist with quick-apply tuning buttons.'
            : 'Pilih gejala yang kamu rasakan di BeamNG untuk mendapat checklist perbaikan berurutan beserta tombol penyesuaian cepat.'}
        </p>
      </div>

      <div className="grid lg:grid-cols-12 gap-5 items-start">
        {/* Symptom selector list */}
        <div className="lg:col-span-5 space-y-2">
          {symptoms.map((sym) => {
            const isActive = sym.id === active.id;
            const relevant = sym.commonGoals.includes(setup.goal);
            return (
              <button
                key={sym.id}
                type="button"
                onClick={() => setSelectedId(sym.id)}
                className={`w-full text-left p-4 rounded-md border transition-all cursor-pointer ${
                  isActive
                    ? 'bg-orange-500/12 border-orange-500 text-zinc-50'
                    : 'cockpit-card text-zinc-200 hover:!border-zinc-500'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="font-display font-semibold text-sm leading-snug">
                    {sym.title}
                  </span>
                </div>
                <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
                  {sym.summary}
                </p>
                {relevant && (
                  <span className="inline-block mt-2 text-[11px] text-emerald-400">
                    {en ? 'Relevant to this build' : 'Relevan dengan setup ini'}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Checklist detail */}
        <section className="lg:col-span-7 cockpit-card p-5 space-y-4">
          <div className="flex items-start gap-2.5 pb-3 border-b border-zinc-800">
            <Stethoscope className="w-5 h-5 text-orange-400 shrink-0 mt-0.5" />
            <div>
              <h3 className="font-display font-bold text-lg text-zinc-50">
                {active.title}
              </h3>
              <p className="text-xs text-zinc-300 mt-1">{active.summary}</p>
            </div>
          </div>

          <div className="space-y-3">
            {active.steps.map((step, idx) => {
              const key = `${active.id}-${idx}`;
              const done = Boolean(checkedSteps[key]);
              return (
                <div
                  key={key}
                  className={`cockpit-well p-4 transition-colors ${
                    done ? '!border-emerald-500/50' : ''
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <button
                      type="button"
                      onClick={() => toggleCheck(key)}
                      aria-label={`${en ? 'Mark done' : 'Tandai selesai'}: ${step.label}`}
                      className="mt-0.5 text-zinc-400 hover:text-emerald-400 transition-colors cursor-pointer shrink-0"
                    >
                      {done ? (
                        <CheckSquare className="w-5 h-5 text-emerald-400" />
                      ) : (
                        <Square className="w-5 h-5" />
                      )}
                    </button>
                    <div className="flex-1 min-w-0">
                      <h4
                        className={`text-sm font-semibold ${
                          done ? 'text-emerald-300 line-through' : 'text-zinc-100'
                        }`}
                      >
                        {idx + 1}. {step.label}
                      </h4>
                      <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
                        {step.detail}
                      </p>
                      {step.patch && (
                        <button
                          type="button"
                          onClick={() => {
                            onApplyPatch(step.patch!, step.label);
                            setCheckedSteps((prev) => ({ ...prev, [key]: true }));
                          }}
                          className="mt-3 px-3 py-1.5 text-xs font-semibold rounded bg-orange-500/15 border border-orange-500/70 text-orange-300 hover:bg-orange-500 hover:text-[#101013] transition-colors cursor-pointer"
                        >
                          {step.fixLabel ?? (en ? 'Apply Adjustment' : 'Terapkan Penyesuaian')}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
