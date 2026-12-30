import React, { Activity, useState, useEffect, useCallback, useLayoutEffect, useRef, Suspense, lazy } from 'react';
import { PAPER_DOI, REPO_URL } from './version';
import { Navbar, ActiveTab } from './components/Navbar';
import { SingleAnalyzer } from './components/SingleAnalyzer';

// Views and modals are code-split: only the Single Analyzer is needed for the
// first paint. Previously every view, plus jsPDF, d3 and the full Firebase
// SDK, shipped in one ~1.9 MB entry chunk.
const BatchProcessor = lazy(() =>
  import('./components/BatchProcessor').then((m) => ({ default: m.BatchProcessor }))
);
const TasView = lazy(() => import('./components/TasView').then((m) => ({ default: m.TasView })));
const TernaryView = lazy(() =>
  import('./components/TernaryView').then((m) => ({ default: m.TernaryView }))
);
const DatasetExplorer = lazy(() =>
  import('./components/DatasetExplorer').then((m) => ({ default: m.DatasetExplorer }))
);
const SavedCollection = lazy(() =>
  import('./components/SavedCollection').then((m) => ({ default: m.SavedCollection }))
);
const DocumentationModal = lazy(() =>
  import('./components/DocumentationModal').then((m) => ({ default: m.DocumentationModal }))
);
const ShareModal = lazy(() =>
  import('./components/ShareModal').then((m) => ({ default: m.ShareModal }))
);
const FeedbackModal = lazy(() =>
  import('./components/FeedbackModal').then((m) => ({ default: m.FeedbackModal }))
);
const PrivacyPolicyModal = lazy(() =>
  import('./components/PrivacyPolicyModal').then((m) => ({ default: m.PrivacyPolicyModal }))
);
const MobileAppModal = lazy(() =>
  import('./components/MobileAppModal').then((m) => ({ default: m.MobileAppModal }))
);

/** Lightweight placeholder shown while a view chunk loads. */
const ViewFallback: React.FC = () => (
  <div className="flex items-center justify-center py-24" role="status" aria-live="polite">
    <div className="flex items-center gap-3 text-stone-400 text-sm">
      <span className="w-4 h-4 rounded-full border-2 border-stone-600 border-t-amber-500 animate-spin" />
      Loading view...
    </div>
  </div>
);
import { BatchRowResult, DeclaredAs, OxideComposition } from './types/geochem';
import { SAMPLE_BENCHMARK_CSVS, classifyBatchRow, parseCSV, processBatchCSV } from './utils/csv';
import { AuthProvider } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { LookToggleLink } from './components/ThemeToggle';
import { getSavedCollection, COLLECTION_CHANGED_EVENT } from './services/collectionService';
import { readSession, writeSession, WorkSession } from './services/sessionService';
import { loadGeorocLibrary, subscribeToLibrary } from './data/georocReference';

const VIEWS: ActiveTab[] = ['single', 'batch', 'tas', 'ternary', 'dataset', 'collection'];

export default function App() {
  // What this tab held before a reload.
  const [restored] = useState(readSession);
  const [activeTab, setActiveTab] = useState<ActiveTab>(VIEWS.find((v) => v === restored.tab) ?? 'single');
  const [visited, setVisited] = useState<ReadonlySet<ActiveTab>>(new Set<ActiveTab>([activeTab]));
  if (!visited.has(activeTab)) setVisited(new Set([...visited, activeTab]));
  const [collectionCount, setCollectionCount] = useState<number>(0);

  // Browser tab, history and bookmarks name the view; Single Sample keeps the
  // indexed title from index.html.
  useEffect(() => {
    const view: Partial<Record<ActiveTab, string>> = {
      batch: 'Bulk CSV', tas: 'TAS Diagram', ternary: 'Ternary Systems',
      dataset: 'Reference Library', collection: 'My Collection',
    };
    document.title = view[activeTab]
      ? `${view[activeTab]} · RockMin ID`
      : 'RockMin ID — Geochemical & Mineral Classifier';
  }, [activeTab]);

  // Benchmark samples are classified AFTER first paint. Running the full
  // batch (CIPW + rock/mineral scoring + stoichiometry for every row) inside
  // a render-phase useMemo blocked the main thread before anything appeared.
  const [batchResults, setBatchResults] = useState<BatchRowResult[]>([]);

  // Bumped whenever the GEOROC reference library finishes loading, so every
  // memoized classification recomputes against the larger library.
  const [libraryVersion, setLibraryVersion] = useState(0);

  useEffect(() => {
    const unsub = subscribeToLibrary(() => setLibraryVersion((v) => v + 1));
    // Fetched after first paint: the app is fully usable on the curated
    // dataset while the larger library downloads.
    const id = window.setTimeout(() => {
      void loadGeorocLibrary();
    }, 0);
    return () => {
      unsub();
      window.clearTimeout(id);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const run = () => {
      if (cancelled) return;
      // The library can finish loading after the user has uploaded a file: classify
      // whatever is there again, and fall back to the demo suite only when empty.
      setBatchResults((prev) => {
        const rows = prev.length ? prev : restored.batch;
        return rows?.length
          ? rows.map((r) =>
              classifyBatchRow(r.rowNumber, r.sampleId, r.rawOxides, {
                trace: r.traceElements,
                belowDetection: r.belowDetection,
                declaredAs: r.declaredAs,
              })
            )
          : processBatchCSV(parseCSV(SAMPLE_BENCHMARK_CSVS.georocVolcanicSuite).rows);
      });
    };
    const id =
      typeof window.requestIdleCallback === 'function'
        ? window.requestIdleCallback(run, { timeout: 2000 })
        : window.setTimeout(run, 0);
    return () => {
      cancelled = true;
      if (typeof window.cancelIdleCallback === 'function') window.cancelIdleCallback(id as number);
      else window.clearTimeout(id as number);
    };
  }, [libraryVersion, restored]);

  // Update collection count
  const refreshCollectionCount = () => {
    const items = getSavedCollection();
    setCollectionCount(items.length);
  };

  // Documentation & Petrological Glossary Modal state
  const [isDocModalOpen, setIsDocModalOpen] = useState<boolean>(false);
  const [docInitialTab, setDocInitialTab] = useState<'manual' | 'glossary' | 'cite'>('manual');

  // Share, Feedback, Privacy, and Install modal states
  const [isShareModalOpen, setIsShareModalOpen] = useState<boolean>(false);
  const [shareSampleDetail, setShareSampleDetail] = useState<{ name?: string; summary?: string }>({});

  const [isFeedbackModalOpen, setIsFeedbackModalOpen] = useState<boolean>(false);
  const [feedbackSampleDetail, setFeedbackSampleDetail] = useState<{ name?: string; context?: string }>({});

  const [isPrivacyModalOpen, setIsPrivacyModalOpen] = useState<boolean>(false);
  const [isMobileModalOpen, setIsMobileModalOpen] = useState<boolean>(false);

  const openDocumentation = (tab: 'manual' | 'glossary' | 'cite' = 'manual') => {
    setDocInitialTab(tab);
    setIsDocModalOpen(true);
  };

  useEffect(() => {
    refreshCollectionCount();
    // Listen for storage events across tabs or local updates
    const handleStorage = () => refreshCollectionCount();
    window.addEventListener('storage', handleStorage);
    window.addEventListener(COLLECTION_CHANGED_EVENT, handleStorage);

    // Global listener to open documentation or glossary from any subcomponent
    const handleOpenDoc = (e: Event) => {
      const customEvent = e as CustomEvent<{ tab?: 'manual' | 'glossary' | 'cite' }>;
      openDocumentation(customEvent.detail?.tab || 'manual');
    };
    window.addEventListener('open-rockmin-doc', handleOpenDoc);

    const handleOpenShare = (e: Event) => {
      const customEvent = e as CustomEvent<{ sampleName?: string; summary?: string }>;
      if (customEvent.detail) {
        setShareSampleDetail(customEvent.detail);
      }
      setIsShareModalOpen(true);
    };
    window.addEventListener('open-rockmin-share', handleOpenShare);

    const handleOpenFeedback = (e: Event) => {
      const customEvent = e as CustomEvent<{ sampleName?: string; context?: string }>;
      if (customEvent.detail) {
        setFeedbackSampleDetail(customEvent.detail);
      }
      setIsFeedbackModalOpen(true);
    };
    window.addEventListener('open-rockmin-feedback', handleOpenFeedback);

    const handleOpenPrivacy = () => setIsPrivacyModalOpen(true);
    window.addEventListener('open-rockmin-privacy', handleOpenPrivacy);

    const handleOpenMobile = () => setIsMobileModalOpen(true);
    window.addEventListener('open-rockmin-mobile', handleOpenMobile);

    return () => {
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener(COLLECTION_CHANGED_EVENT, handleStorage);
      window.removeEventListener('open-rockmin-doc', handleOpenDoc);
      window.removeEventListener('open-rockmin-share', handleOpenShare);
      window.removeEventListener('open-rockmin-feedback', handleOpenFeedback);
      window.removeEventListener('open-rockmin-privacy', handleOpenPrivacy);
      window.removeEventListener('open-rockmin-mobile', handleOpenMobile);
    };
    // Listeners are global and stable; they must not be torn down and
    // re-registered on every tab change.
  }, []);

  // Active sample state for Single Analyzer workbench
  const [activeSampleName, setActiveSampleName] = useState<string>(restored.name ?? 'N-MORB Basalt (Pacific)');
  const [activeOxides, setActiveOxides] = useState<OxideComposition>(restored.oxides ?? {
    SiO2: 50.45,
    TiO2: 1.48,
    Al2O3: 15.28,
    FeO: 8.85,
    Fe2O3: 1.45,
    MnO: 0.17,
    MgO: 7.78,
    CaO: 11.62,
    Na2O: 2.65,
    K2O: 0.14,
    P2O5: 0.12,
    LOI: 0.45,
  });

  // Handler to inspect a sample from batch, dataset, or collection in the Single Analyzer
  const [activeTrace, setActiveTrace] = useState<Record<string, number> | undefined>(restored.trace);
  const [activeDeclared, setActiveDeclared] = useState<DeclaredAs | undefined>(restored.declared);
  const handleInspectSample = (oxides: OxideComposition, sampleName: string, trace?: Record<string, number>, declared?: DeclaredAs) => {
    setActiveTrace(trace);
    setActiveDeclared(declared);
    setActiveOxides(oxides);
    setActiveSampleName(sampleName);
    setAnalyzerKey((k) => k + 1);
    setActiveTab('single');
  };

  // Analyzer edits feed the TAS and ternary tabs without remounting it.
  const [analyzerKey, setAnalyzerKey] = useState(0);
  const analyzerExtras = useRef<Pick<WorkSession, 'trace' | 'declared'>>(restored);
  const handleAnalyzerChange = useCallback(
    (oxides: OxideComposition, sampleName: string, extras: Pick<WorkSession, 'trace' | 'declared'>) => {
      setActiveOxides(oxides);
      setActiveSampleName(sampleName);
      analyzerExtras.current = extras;
    },
    []
  );

  // Written when the page goes away, and in a layout cleanup so that it is already there
  // when the error boundary reloads an outdated page.
  const session = useRef<() => WorkSession>(() => ({}));
  useLayoutEffect(() => {
    session.current = () => ({
      tab: activeTab,
      name: activeSampleName,
      oxides: activeOxides,
      trace: analyzerExtras.current.trace,
      declared: analyzerExtras.current.declared,
      batch: batchResults.map(({ rowNumber, sampleId, rawOxides, traceElements, belowDetection, declaredAs }) => ({
        rowNumber, sampleId, rawOxides, traceElements, belowDetection, declaredAs,
      })),
    });
  });
  useLayoutEffect(() => {
    const save = () => writeSession(session.current());
    window.addEventListener('pagehide', save);
    return () => {
      window.removeEventListener('pagehide', save);
      save();
    };
  }, []);

  return (
    <ThemeProvider>
      <AuthProvider>
        <div className="min-h-screen bg-stone-950 text-stone-100 flex flex-col font-sans selection:bg-amber-600 selection:text-white transition-colors duration-200">
          {/* Keyboard users jump past the header and tab bar. */}
          <a
            href="#main"
            className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[60] focus:px-4 focus:py-2 focus:rounded-lg focus:bg-amber-600 focus:text-white focus:text-sm focus:font-semibold focus:shadow-lg"
          >
            Skip to content
          </a>
          {/* Top Navigation */}
          <Navbar
            activeTab={activeTab}
            onTabChange={setActiveTab}
            batchCount={batchResults.length}
            collectionCount={collectionCount}
            onOpenDocumentation={openDocumentation}
            onOpenShare={() => setIsShareModalOpen(true)}
            onOpenFeedback={() => setIsFeedbackModalOpen(true)}
            onOpenPrivacy={() => setIsPrivacyModalOpen(true)}
            onOpenMobileApp={() => setIsMobileModalOpen(true)}
          />

          {/* Publication and source, one quiet line under the navigation */}
          <div className="edge-bleed w-full bg-stone-900/60 border-b border-stone-800 text-xs text-stone-400">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-1.5 flex flex-wrap items-center gap-x-4 gap-y-1">
              <span>
                Published in{' '}
                <a
                  href={`https://doi.org/${PAPER_DOI}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-amber-400 hover:text-amber-300 font-medium underline"
                >
                  SoftwareX 36 (2026) 103264
                </a>{' '}
                <span className="hidden sm:inline">(Tiwari &amp; Ghosh, open access)</span>
              </span>
              <a
                href={REPO_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="text-amber-400 hover:text-amber-300 font-medium underline"
              >
                Source code on GitHub
              </a>
              <button
                onClick={() => openDocumentation('cite')}
                className="hover:text-amber-300 font-medium underline cursor-pointer"
              >
                How to cite
              </button>
            </div>
          </div>

          {/* Main Content Area */}
          <main id="main" tabIndex={-1} className="flex-1 outline-none max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6">
            {/* Visited views stay mounted but hidden, so switching tabs never discards
                typed trace elements, plotted points, column mappings or undo history. */}
            {VIEWS.filter((v) => visited.has(v)).map((view) => (
              <Activity key={view} mode={view === activeTab ? 'visible' : 'hidden'}>
                <Suspense fallback={<ViewFallback />}>
                  {view === 'single' && (
                    <SingleAnalyzer
                      key={analyzerKey}
                      initialOxides={activeOxides}
                      initialTrace={activeTrace}
                      initialDeclared={activeDeclared}
                      sampleName={activeSampleName}
                      libraryVersion={libraryVersion}
                      onSampleChange={handleAnalyzerChange}
                    />
                  )}
                  {view === 'batch' && (
                    <BatchProcessor
                      batchResults={batchResults}
                      setBatchResults={setBatchResults}
                      onInspectSample={handleInspectSample}
                    />
                  )}
                  {view === 'tas' && (
                    <TasView
                      batchResults={batchResults}
                      activeSampleOxides={activeOxides}
                      activeSampleName={activeSampleName}
                      onSelectSample={handleInspectSample}
                    />
                  )}
                  {view === 'ternary' && (
                    <TernaryView
                      batchResults={batchResults}
                      activeSampleOxides={activeOxides}
                      activeSampleName={activeSampleName}
                      onSelectSample={handleInspectSample}
                    />
                  )}
                  {view === 'dataset' && <DatasetExplorer onSelectComposition={handleInspectSample} />}
                  {view === 'collection' && <SavedCollection onLoadSampleToAnalyzer={handleInspectSample} />}
                </Suspense>
              </Activity>
            ))}
          </main>

          {/* Modals are mounted only while open, so their chunks (and jsPDF,
              which the documentation manual pulls in) are never fetched
              unless the user actually opens them. */}
          <Suspense fallback={null}>
            {isDocModalOpen && (
              <DocumentationModal
                isOpen={isDocModalOpen}
                onClose={() => setIsDocModalOpen(false)}
                initialTab={docInitialTab}
              />
            )}

            {isShareModalOpen && (
              <ShareModal
                isOpen={isShareModalOpen}
                onClose={() => setIsShareModalOpen(false)}
                activeSampleName={shareSampleDetail.name || activeSampleName}
                activeSampleSummary={shareSampleDetail.summary}
              />
            )}

            {isFeedbackModalOpen && (
              <FeedbackModal
                isOpen={isFeedbackModalOpen}
                onClose={() => setIsFeedbackModalOpen(false)}
                activeSampleName={feedbackSampleDetail.name || activeSampleName}
                activeSampleContext={feedbackSampleDetail.context}
              />
            )}

            {isPrivacyModalOpen && (
              <PrivacyPolicyModal
                isOpen={isPrivacyModalOpen}
                onClose={() => setIsPrivacyModalOpen(false)}
              />
            )}

            {isMobileModalOpen && (
              <MobileAppModal
                isOpen={isMobileModalOpen}
                onClose={() => setIsMobileModalOpen(false)}
              />
            )}
          </Suspense>

          {/* Global Footer */}
          <footer className="w-full bg-stone-900 border-t border-stone-800 py-6 text-xs text-stone-500">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4">
              <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-center">
                <span className="w-2 h-2 rounded-full bg-amber-500"></span>
                <span className="text-stone-400 font-medium">RockMin ID</span>
                <span className="hidden sm:inline" aria-hidden="true">&bull;</span>
                <span>Mineral &amp; Rock Geochemical Engine</span>
                <span className="hidden sm:inline" aria-hidden="true">&bull;</span>
                <span>
                  Created by{' '}
                  <a
                    href="https://kishangeo.github.io"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-amber-400 hover:text-amber-300 font-medium underline transition-colors"
                  >
                    Kishan Tiwari
                  </a>
                </span>
              </div>

              {/* Quick documentation, privacy, feedback, install shortcuts */}
              <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 sm:gap-3 text-stone-400">
                <LookToggleLink className="hover:text-amber-300 transition-colors font-medium cursor-pointer" />
                <span className="hidden sm:inline" aria-hidden="true">&bull;</span>
                <button
                  onClick={() => setIsPrivacyModalOpen(true)}
                  className="hover:text-amber-300 transition-colors font-medium cursor-pointer"
                >
                  Privacy Policy
                </button>
                <span className="hidden sm:inline" aria-hidden="true">&bull;</span>
                <button
                  onClick={() => setIsFeedbackModalOpen(true)}
                  className="hover:text-amber-300 transition-colors font-medium cursor-pointer"
                >
                  Feedback
                </button>
                <span className="hidden sm:inline" aria-hidden="true">&bull;</span>
                <button
                  onClick={() => setIsShareModalOpen(true)}
                  className="hover:text-amber-300 transition-colors font-medium cursor-pointer"
                >
                  Share
                </button>
                <span className="hidden sm:inline" aria-hidden="true">&bull;</span>
                <button
                  onClick={() => setIsMobileModalOpen(true)}
                  className="hover:text-emerald-400 transition-colors font-medium cursor-pointer"
                >
                  Install App
                </button>
                <span className="hidden sm:inline" aria-hidden="true">&bull;</span>
                <button
                  onClick={() => openDocumentation('manual')}
                  className="hover:text-amber-300 transition-colors font-medium cursor-pointer"
                >
                  Manual
                </button>
                <span className="hidden sm:inline" aria-hidden="true">&bull;</span>
                <button
                  onClick={() => openDocumentation('glossary')}
                  className="hover:text-amber-300 transition-colors font-medium cursor-pointer"
                >
                  Glossary
                </button>
                <span className="hidden sm:inline" aria-hidden="true">&bull;</span>
                <button
                  onClick={() => openDocumentation('cite')}
                  className="hover:text-amber-300 transition-colors font-medium cursor-pointer"
                >
                  How to Cite
                </button>
                <span className="hidden sm:inline" aria-hidden="true">&bull;</span>
                <a
                  href={`https://doi.org/${PAPER_DOI}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-amber-300 transition-colors font-medium"
                >
                  Paper
                </a>
                <span className="hidden sm:inline" aria-hidden="true">&bull;</span>
                <a
                  href={REPO_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-amber-300 transition-colors font-medium"
                >
                  GitHub
                </a>
              </div>
            </div>
          </footer>
        </div>
      </AuthProvider>
    </ThemeProvider>
  );
}
