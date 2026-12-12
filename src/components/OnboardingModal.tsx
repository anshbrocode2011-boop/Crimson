import React, { useState } from 'react';
import { ArrowRight, ArrowLeft, Check, Sparkles, Moon, Sun, Code2, Brain, PenTool, Compass, Layers } from 'lucide-react';
import { LUA_LOGO_URL } from '../constants/assets';
import { ThemeMode } from '../types/assistant';
import { triggerHaptic } from '../utils/haptics';

export interface OnboardingAnswers {
  primaryGoal: string;
  referralSource: string;
  theme: ThemeMode;
}

interface OnboardingModalProps {
  isOpen: boolean;
  username: string;
  onComplete: (answers: OnboardingAnswers) => void;
}

export const OnboardingModal: React.FC<OnboardingModalProps> = ({
  isOpen,
  username,
  onComplete,
}) => {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [primaryGoal, setPrimaryGoal] = useState<string>('Coding & Software Engineering');
  const [referralSource, setReferralSource] = useState<string>('Web / Google Search');
  const [selectedTheme, setSelectedTheme] = useState<ThemeMode>('celestial');

  if (!isOpen) return null;

  const goalOptions = [
    { label: 'Coding & Software Engineering', icon: Code2, desc: 'Architecture, debugging, and clean implementations' },
    { label: 'Problem Solving & Deep Analysis', icon: Brain, desc: 'Logical reasoning, calculations, and structured answers' },
    { label: 'Creative Writing & Brainstorming', icon: PenTool, desc: 'Writing, content generation, and new ideas' },
    { label: 'General Knowledge & Daily Inquiries', icon: Compass, desc: 'Fast answers, explanations, and daily assistance' },
  ];

  const referralOptions = [
    'Web / Google Search',
    'Twitter / X',
    'YouTube or Tech Stream',
    'Recommended by Friend or Colleague',
    'Developer Community / GitHub',
  ];

  const handleNext = () => {
    triggerHaptic('tap');
    if (step < 3) {
      setStep((prev) => (prev + 1) as 1 | 2 | 3);
    } else {
      triggerHaptic('thinking');
      onComplete({
        primaryGoal,
        referralSource,
        theme: selectedTheme,
      });
    }
  };

  const handleBack = () => {
    triggerHaptic('tap');
    if (step > 1) {
      setStep((prev) => (prev - 1) as 1 | 2 | 3);
    }
  };

  return (
    <div className="fixed top-0 right-0 bottom-0 left-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/75 sm:backdrop-blur-md overflow-y-auto scroll-touch">
      {/* Modal Container */}
      <div className="relative w-full max-w-lg max-h-[92vh] overflow-y-auto scroll-touch rounded-2xl sm:rounded-[28px] p-4 sm:p-7 bg-white text-slate-900 border border-white/70 shadow-2xl ring-1 ring-black/[0.05] transition-all my-auto">
        {/* Soft decorative specular aura */}
        <div className="absolute -top-12 left-1/2 -translate-x-1/2 w-56 h-24 bg-gradient-to-r from-purple-300/40 via-blue-300/40 to-blue-300/40 rounded-full blur-2xl pointer-events-none" />

        {/* Top Header: Logo & Stepper */}
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl p-1 bg-white/80 border border-slate-200/90 shadow-sm overflow-hidden flex items-center justify-center backdrop-blur-md">
              <img
                src={LUA_LOGO_URL}
                alt="Crimson Logo"
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain"
              />
            </div>
            <div>
              <h2 className="text-sm font-bold tracking-tight text-slate-900">
                Welcome, {username}
              </h2>
              <p className="text-[11px] text-slate-500 font-medium">
                Personalize your experience
              </p>
            </div>
          </div>

          {/* Stepper Dots */}
          <div className="flex items-center gap-1.5 bg-slate-100/80 px-2.5 py-1 rounded-full border border-slate-200/60">
            {[1, 2, 3].map((s) => (
              <div
                key={s}
                className={`h-1.5 rounded-full transition-all duration-300 ${
                  step === s
                    ? 'w-6 bg-slate-900'
                    : step > s
                    ? 'w-2 bg-emerald-500'
                    : 'w-2 bg-slate-300'
                }`}
              />
            ))}
          </div>
        </div>

        {/* Question 1: Primary Goal */}
        {step === 1 && (
          <div className="animate-in fade-in slide-in-from-right-2 duration-200 space-y-4">
            <div>
              <span className="px-2.5 py-0.5 rounded-full text-[10px] uppercase font-bold tracking-wider text-blue-800 bg-blue-50 border border-blue-200/80 inline-block mb-1.5">
                Question 1 of 3
              </span>
              <h3 className="text-base font-bold text-slate-900">
                What will you primarily use Crimson for?
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                We'll calibrate Crimson's tone and depth to best fit your workflow.
              </p>
            </div>

            <div className="space-y-2 pt-1">
              {goalOptions.map((opt) => {
                const Icon = opt.icon;
                const isSelected = primaryGoal === opt.label;
                return (
                  <button
                    key={opt.label}
                    type="button"
                    onClick={() => {
                      setPrimaryGoal(opt.label);
                      triggerHaptic('tap');
                    }}
                    className={`w-full p-3 rounded-2xl border text-left transition-all flex items-start gap-3 cursor-pointer ${
                      isSelected
                        ? 'bg-white/95 border-slate-900 shadow-sm ring-1 ring-slate-900'
                        : 'bg-white/60 border-slate-200/80 hover:border-slate-300 hover:bg-white/90 backdrop-blur-md'
                    }`}
                  >
                    <div
                      className={`p-2 rounded-xl transition-colors shrink-0 mt-0.5 ${
                        isSelected
                          ? 'bg-slate-900 text-white'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="text-xs font-semibold text-slate-900 flex items-center justify-between">
                        <span>{opt.label}</span>
                        {isSelected && <Check className="w-3.5 h-3.5 text-slate-900" />}
                      </div>
                      <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                        {opt.desc}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Question 2: Where did you hear about us? */}
        {step === 2 && (
          <div className="animate-in fade-in slide-in-from-right-2 duration-200 space-y-4">
            <div>
              <span className="px-2.5 py-0.5 rounded-full text-[10px] uppercase font-bold tracking-wider text-purple-700 bg-purple-50 border border-purple-200/60 inline-block mb-1.5">
                Question 2 of 3
              </span>
              <h3 className="text-base font-bold text-slate-900">
                Where did you hear about us?
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Help us understand how you discovered Crimson Celestial AI.
              </p>
            </div>

            <div className="space-y-2 pt-1">
              {referralOptions.map((option) => {
                const isSelected = referralSource === option;
                return (
                  <button
                    key={option}
                    type="button"
                    onClick={() => {
                      setReferralSource(option);
                      triggerHaptic('tap');
                    }}
                    className={`w-full px-4 py-3 rounded-2xl border text-left transition-all flex items-center justify-between cursor-pointer ${
                      isSelected
                        ? 'bg-white/95 border-slate-900 shadow-sm ring-1 ring-slate-900 text-slate-900 font-semibold'
                        : 'bg-white/60 border-slate-200/80 hover:border-slate-300 hover:bg-white/90 backdrop-blur-md text-slate-700'
                    }`}
                  >
                    <span className="text-xs">{option}</span>
                    {isSelected && <Check className="w-4 h-4 text-slate-900" />}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Question 3: Appearance & Apple Glass Theme */}
        {step === 3 && (
          <div className="animate-in fade-in slide-in-from-right-2 duration-200 space-y-4">
            <div>
              <span className="px-2.5 py-0.5 rounded-full text-[10px] uppercase font-bold tracking-wider text-indigo-700 bg-indigo-50 border border-indigo-200/60 inline-block mb-1.5">
                Final Step • Appearance
              </span>
              <h3 className="text-base font-bold text-slate-900">
                Choose your preferred theme
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Experience Apple Glass visionOS frosted translucency, Celestial space, or Pure White.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              {/* Celestial Dark Mode (Apple Glass Frosted Dark) */}
              <button
                type="button"
                onClick={() => {
                  setSelectedTheme('celestial');
                  triggerHaptic('switch');
                }}
                className={`p-4 rounded-2xl border text-left transition-all flex flex-col justify-between cursor-pointer relative overflow-hidden ${
                  selectedTheme === 'celestial'
                    ? 'border-cyan-500 ring-2 ring-cyan-500/80 bg-slate-950/95 text-white shadow-xl shadow-cyan-500/20'
                    : 'bg-slate-900/80 text-slate-300 border-slate-800 hover:border-slate-700 backdrop-blur-md'
                }`}
              >
                <div className="flex items-center justify-between w-full mb-3">
                  <div className="w-9 h-9 rounded-xl bg-cyan-500/20 border border-cyan-400/40 flex items-center justify-center text-cyan-300 shadow-[0_0_12px_rgba(6,182,212,0.4)]">
                    <Moon className="w-4 h-4" />
                  </div>
                  {selectedTheme === 'celestial' && (
                    <span className="w-5 h-5 rounded-full bg-cyan-400 text-slate-950 flex items-center justify-center font-bold">
                      <Check className="w-3 h-3 stroke-[3]" />
                    </span>
                  )}
                </div>
                <div>
                  <div className="flex items-center gap-1.5">
                    <h4 className="text-xs font-bold text-white">Celestial Dark</h4>
                    <span className="px-1.5 py-0.2 rounded-full text-[9px] bg-cyan-400/20 text-cyan-300 font-mono font-semibold">
                      Apple Glass
                    </span>
                  </div>
                  <p className="text-[10px] text-slate-400 mt-1 leading-snug">
                    Frosted visionOS glass texture over deep celestial starfield
                  </p>
                </div>
              </button>

              {/* Light Mode (Apple Glass Frosted Bright) */}
              <button
                type="button"
                onClick={() => {
                  setSelectedTheme('light');
                  triggerHaptic('switch');
                }}
                className={`p-4 rounded-2xl border text-left transition-all flex flex-col justify-between cursor-pointer relative overflow-hidden ${
                  selectedTheme === 'light'
                    ? 'border-slate-900 ring-2 ring-slate-900 bg-white text-slate-900 shadow-xl'
                    : 'bg-white/80 text-slate-700 border-slate-200 hover:bg-white backdrop-blur-md'
                }`}
              >
                <div className="flex items-center justify-between w-full mb-3">
                  <div className="w-9 h-9 rounded-xl bg-amber-50 border border-amber-200/80 flex items-center justify-center text-amber-500">
                    <Sun className="w-4 h-4" />
                  </div>
                  {selectedTheme === 'light' && (
                    <span className="w-5 h-5 rounded-full bg-slate-900 text-white flex items-center justify-center font-bold">
                      <Check className="w-3 h-3 stroke-[3]" />
                    </span>
                  )}
                </div>
                <div>
                  <div className="flex items-center gap-1.5">
                    <h4 className="text-xs font-bold text-slate-900">Daylight Studio</h4>
                    <span className="px-1.5 py-0.2 rounded-full text-[9px] bg-amber-500/20 text-amber-700 font-mono font-semibold">
                      Apple Glass
                    </span>
                  </div>
                  <p className="text-[10px] text-slate-500 mt-1 leading-snug">
                    Luminous frosted glass texture with daylight clarity
                  </p>
                </div>
              </button>
            </div>
          </div>
        )}

        {/* Footer Navigation Buttons */}
        <div className="mt-7 pt-4 border-t border-slate-100 flex items-center justify-between gap-3">
          {step > 1 ? (
            <button
              type="button"
              onClick={handleBack}
              className="py-2.5 px-4 rounded-xl text-xs font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back</span>
            </button>
          ) : (
            <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
              <Sparkles className="w-3.5 h-3.5 text-blue-700" />
              <span>Quick 1-min setup</span>
            </div>
          )}

          <button
            type="button"
            onClick={handleNext}
            className="py-2.5 px-5 rounded-xl text-xs font-bold bg-slate-900 hover:bg-slate-800 text-white shadow-md hover:shadow-lg transition-all flex items-center gap-2 cursor-pointer active:scale-95"
          >
            <span>{step === 3 ? 'Finish & Launch' : 'Continue'}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
