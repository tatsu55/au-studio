import React, { useState } from 'react';
import { BookOpen, History, Library, Zap } from 'lucide-react';
import type { SubjectCode } from './types/exam';
import { LibraryView } from './components/LibraryView';
import { DojoView } from './components/DojoView';
import { PracticeWorkspace } from './components/PracticeWorkspace';
import { HistorySettingsView } from './components/HistorySettingsView';

type AppTab = 'library' | 'dojo' | 'practice' | 'history';

interface ActivePractice {
  year: string;
  subject: SubjectCode;
  sessionId?: string;
}

const NAV_ITEMS = [
  ['library', 'ライブラリ', Library],
  ['dojo', '道場', Zap],
  ['practice', '演習', BookOpen],
  ['history', '履歴・設定', History],
] as const;

export const App: React.FC = () => {
  const [tab, setTab] = useState<AppTab>('library');
  const [activePractice, setActivePractice] = useState<ActivePractice>({
    year: '令和7年度',
    subject: 'A-2',
  });

  const openPractice = (year: string, subject: SubjectCode, sessionId?: string) => {
    setActivePractice({ year, subject, sessionId });
    setTab('practice');
  };

  return (
    <div className="h-full flex flex-col bg-[#0f1115] text-[#e6e9ef]">
      <nav className="hidden md:flex shrink-0 items-center justify-between border-b border-[#262b36] bg-[#14171f] px-5 h-12">
        <div className="flex items-center gap-2.5">
          <div className="w-6 h-6 rounded-md bg-[#4f8cff]/15 border border-[#4f8cff]/40 flex items-center justify-center text-[11px] font-bold text-[#4f8cff]">
            AU
          </div>
          <span className="text-sm font-semibold tracking-tight">AU Studio</span>
          <span className="text-[11px] text-[#8b93a6] border-l border-[#262b36] pl-2.5">
            システム監査技術者試験 CBT対応
          </span>
        </div>

        <div className="flex items-center gap-1">
          {NAV_ITEMS.map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                tab === id
                  ? 'bg-[#4f8cff]/15 text-[#9bc0ff] border border-[#4f8cff]/35'
                  : 'text-[#8b93a6] hover:text-[#e6e9ef] hover:bg-[#1c202a]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {label}
            </button>
          ))}
        </div>
      </nav>

      <main className="flex-1 min-h-0 overflow-hidden pb-14 md:pb-0">
        {tab === 'library' && (
          <div className="h-full overflow-y-auto px-3 sm:px-6 py-4 sm:py-5 max-w-6xl mx-auto">
            <LibraryView onOpenPractice={(year, subject) => openPractice(year, subject)} />
          </div>
        )}

        {tab === 'dojo' && (
          <div className="h-full overflow-y-auto px-3 sm:px-6 py-3 sm:py-5 max-w-3xl mx-auto">
            <DojoView />
          </div>
        )}

        {tab === 'practice' && (
          <PracticeWorkspace
            year={activePractice.year}
            subject={activePractice.subject}
            initialSessionId={activePractice.sessionId}
            onBack={() => setTab('library')}
          />
        )}

        {tab === 'history' && (
          <div className="h-full overflow-y-auto px-3 sm:px-6 py-4 sm:py-5 max-w-5xl mx-auto">
            <HistorySettingsView
              onResumeSession={(year, subject, sessionId) =>
                openPractice(year, subject, sessionId)
              }
            />
          </div>
        )}
      </main>

      <nav className="md:hidden fixed bottom-0 inset-x-0 z-40 h-14 border-t border-[#262b36] bg-[#14171f]/95 backdrop-blur-md grid grid-cols-4">
        {NAV_ITEMS.map(([id, label, Icon]) => {
          const active = tab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
                active ? 'text-[#4f8cff]' : 'text-[#8b93a6]'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
};

export default App;
