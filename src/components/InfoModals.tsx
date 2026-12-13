import { X, Shield, FileText } from 'lucide-react';
import { TranslationSet } from '../types';
import { useEscapeKey } from '../hooks/useEscapeKey';

interface InfoModalProps {
  type: 'privacy' | 'terms';
  t: TranslationSet;
  onClose: () => void;
}

export default function InfoModals({
  type,
  t,
  onClose,
}: InfoModalProps) {
  useEscapeKey(onClose);

  const sections = type === 'privacy' ? t.privacySections : t.termsSections;

  return (
    <div
      className="fixed inset-0 z-50 overflow-y-auto flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
    >
      {/* Overlay backdrop */}
      <div
        className="fixed inset-0 bg-brand-darker/85 backdrop-blur-md transition-opacity"
        onClick={onClose}
      />

      {/* Main Container */}
      <div className="relative bg-white dark:bg-brand-charcoal text-brand-charcoal dark:text-gray-100 rounded-2xl max-w-2xl w-full overflow-hidden shadow-2xl border border-brand-gray/30 dark:border-brand-medium/20 z-10 animate-fade-in text-left">
        {/* Close Button */}
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 right-4 p-2 rounded-full hover:bg-black/5 dark:hover:bg-white/5 text-gray-500 dark:text-gray-400 hover:text-brand-gold transition-colors z-20 cursor-pointer"
          aria-label={t.close}
        >
          <X className="w-5 h-5" />
        </button>

        {/* Modal Header */}
        <div className="p-6 sm:p-8 border-b border-brand-gray/20 dark:border-brand-medium/10 flex items-center space-x-3 bg-brand-light dark:bg-brand-dark/25">
          <div className="p-2.5 rounded-xl bg-brand-gold/15 text-brand-gold border border-brand-gold/30">
            {type === 'privacy' ? <Shield className="w-5 h-5" /> : <FileText className="w-5 h-5" />}
          </div>
          <div>
            <h3 className="font-serif text-xl font-bold">
              {type === 'privacy' ? t.privacyPolicy : t.termsTitle}
            </h3>
            <p className="text-[11px] text-gray-400 mt-0.5">{t.lastUpdated}</p>
          </div>
        </div>

        {/* Modal Prose Content */}
        <div className="p-6 sm:p-8 space-y-4 max-h-[60vh] overflow-y-auto text-sm leading-relaxed text-gray-600 dark:text-gray-300">
          {sections.map((section, idx) => (
            <div key={idx} className="space-y-1.5">
              <p className="font-semibold text-brand-dark dark:text-white">{section.heading}</p>
              <p>{section.body}</p>
            </div>
          ))}
        </div>

        {/* Modal Footer */}
        <div className="p-4 sm:p-6 border-t border-brand-gray/20 dark:border-brand-medium/10 flex justify-end bg-brand-light/35 dark:bg-brand-dark/15">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-brand-gold hover:bg-brand-gold-light text-brand-dark font-bold text-xs shadow-md transition-all cursor-pointer"
          >
            {t.understood}
          </button>
        </div>
      </div>
    </div>
  );
}
