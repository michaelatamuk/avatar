import { useEffect, useState } from 'react';
import { Navigate, Outlet, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom';
import { DemoBanner } from './components/DemoBanner';
import { EmbedPage } from './components/EmbedPage';
import { NotFound } from './components/NotFound';
import { SharePage } from './components/SharePage';
import { VerifyPage } from './components/VerifyPage';
import { ROUTES } from './routes';
import { AppShell } from './shell/AppShell';
import { AppProviders } from './state/AppProviders';
import { readCalmDefault, writeCalmDefault } from './state/studioPreferences';
import { useCapabilities } from './state/CapabilitiesProvider';
import { useConversations } from './state/ConversationsProvider';
import { usePersonas } from './state/PersonasProvider';
import { ViewBoundary } from './ui/ErrorBoundary';
import { AskView } from './views/ask/AskView';
import { HomeView } from './views/home/HomeView';
import { AppsHubView } from './views/apps/AppsHubView';
import { ImagineStudio } from './views/imagine/ImagineStudio';
import { AnimateStudio } from './views/animate/AnimateStudio';
import { LookStudio } from './views/look/LookStudio';
import { SingStudio } from './views/sing/SingStudio';
import { SoundStudio } from './views/sound/SoundStudio';
import { EnhanceTool } from './views/tools/EnhanceTool';
import { CutoutTool } from './views/tools/CutoutTool';
import { CleanTool } from './views/tools/CleanTool';
import { SculptTool } from './views/tools/SculptTool';
import { StartView } from './views/start/StartView';
import { LabsLayout } from './views/labs/LabsLayout';
import { LibraryView } from './views/library/LibraryView';
import { CreatePersonaView } from './views/persona/CreatePersonaView';
import { PersonaView } from './views/persona/PersonaView';
import { PracticeHome } from './views/practice/PracticeHome';
import { PracticeRoom } from './views/practice/PracticeRoom';
import { ReviewView } from './views/practice/ReviewView';
import { ClipResult } from './views/present/ClipResult';
import { PresentHome } from './views/present/PresentHome';
import { PresentStudio } from './views/present/PresentStudio';
import { QuickClipStudio } from './views/present/QuickClipStudio';
import { SettingsLayout } from './views/settings/SettingsLayout';
import { CareRunner } from './views/studios/CareRunner';
import { DocentStudio } from './views/studios/DocentStudio';
import { DubStudio } from './views/studios/DubStudio';
import { LessonStudio } from './views/studios/LessonStudio';
import { MusicVideoStudio } from './views/studios/MusicVideoStudio';
import { TabletopStudio } from './views/studios/TabletopStudio';
import { StoryboardStudio } from './views/studios/StoryboardStudio';
import { ArchiveStudio } from './views/studios/ArchiveStudio';
import { AudioDescriptionStudio } from './views/studios/AudioDescriptionStudio';
import { KaraokeStudio } from './views/studios/KaraokeStudio';
import { ExhibitStudio } from './views/studios/ExhibitStudio';
import { ShortsStudio } from './views/studios/ShortsStudio';
import { DocumentaryStudio } from './views/studios/DocumentaryStudio';
import { VisualNovelStudio } from './views/studios/VisualNovelStudio';
import { LanguageStudio } from './views/studios/LanguageStudio';
import { BriefingStudio } from './views/studios/BriefingStudio';
import { MediaDeskStudio } from './views/studios/MediaDeskStudio';
import { AccessStudio } from './views/studios/AccessStudio';
import { LookbookStudio } from './views/studios/LookbookStudio';
import { CampaignStudio } from './views/studios/CampaignStudio';
import { LiveShowStudio } from './views/studios/LiveShowStudio';
import { VenueStudio } from './views/studios/VenueStudio';
import { PuppetStudio } from './views/studios/PuppetStudio';
import { ChoreoStudio } from './views/studios/ChoreoStudio';
import { PodcastStudio } from './views/studios/PodcastStudio';
import { OtherToolsView } from './views/studios/OtherToolsView';
import { KitchenPage } from './views/tools/KitchenPage';
import { DressPage, RelightPage, RestylePage, RevoicePage } from './views/tools/StandaloneToolPages';
import {
  DiagramToolPage,
  GestureToolPage,
  MirrorToolPage,
  MixMasterToolPage,
  ScanToolPage,
  ScribeToolPage,
  SenseToolPage,
  VectorToolPage,
  VerifyToolPage,
} from './views/tools/ToolPanelPages';
import { MemoirChapter } from './views/studios/MemoirChapter';
import { MemoirHome } from './views/studios/MemoirHome';
import { MemoirLegacySettings } from './views/studios/MemoirLegacySettings';
import { MemoirRecord } from './views/studios/MemoirRecord';
import { StorybookStudio } from './views/studios/StorybookStudio';
import { StudiosView } from './views/studios/StudiosView';
import { TalkView } from './views/talk/TalkView';
import { WelcomeView } from './views/welcome/WelcomeView';
import { MemoirWelcome } from './views/welcome/MemoirWelcome';

function ShareRoute() {
  const { token = '' } = useParams();
  return <SharePage token={decodeURIComponent(token)} />;
}

function EmbedRoute() {
  const { token = '' } = useParams();
  return <EmbedPage token={decodeURIComponent(token)} />;
}

function NewShellLayout() {
  const navigate = useNavigate();
  const location = useLocation();
  const { personas, activePersonaId, selectPersona } = usePersonas();
  const { conversations, openConversation } = useConversations();
  const [calm, setCalm] = useState(() => readCalmDefault());
  const { mock } = useCapabilities();

  useEffect(() => {
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
    }
  }, [location.pathname]);

  return (
    <div className={calm ? 'calm-mode' : undefined} data-calm={calm ? 'true' : undefined}>
      <AppShell
        personas={personas}
        activePersonaId={activePersonaId}
        onSelectPersona={(personaId) => {
          selectPersona(personaId);
          navigate(`/personas/${personaId}`);
        }}
        conversations={conversations}
        onOpenConversation={(conversationId) => {
          void openConversation(conversationId);
          navigate('/chat');
        }}
        onCreate={(outcome) => {
          if (outcome === 'photo-clip') navigate('/present/quick');
          else if (outcome === 'clip') navigate('/present/new');
          else if (outcome === 'imagine') navigate('/imagine');
          else if (outcome === 'animate') navigate('/animate');
          else if (outcome === 'look') navigate('/look');
          else if (outcome === 'sing') navigate('/sing');
          else if (outcome === 'practice') navigate('/practice');
          else if (outcome === 'ask') navigate('/ask');
          else navigate('/personas/new');
        }}
        onToggleCalm={() => {
          setCalm((value) => {
            const next = !value;
            writeCalmDefault(next);
            return next;
          });
        }}
      >
        {mock && <DemoBanner />}
        <ViewBoundary>
          <Outlet />
        </ViewBoundary>
      </AppShell>
    </div>
  );
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<AppProviders><StartView /></AppProviders>} />
      <Route path="/welcome" element={<WelcomeView />} />
      <Route path="/welcome/memoir" element={<MemoirWelcome />} />
      <Route path={ROUTES.verify} element={<VerifyPage />} />
      <Route path="/share/:token" element={<ShareRoute />} />
      <Route path="/embed/:token" element={<EmbedRoute />} />
      <Route path={ROUTES.legacyStudio} element={<Navigate to={ROUTES.home} replace />} />
      <Route element={<AppProviders><NewShellLayout /></AppProviders>}>
        <Route path="/home" element={<HomeView />} />
        <Route path="/apps" element={<AppsHubView />} />
        <Route path="/login" element={<HomeView />} />
        <Route path="/register" element={<HomeView />} />
        <Route path="/chat" element={<TalkView />} />
        <Route path="/personas/new" element={<CreatePersonaView />} />
        <Route path="/personas/:id/:tab?" element={<PersonaView />} />
        <Route path="/practice" element={<PracticeHome />} />
        <Route path="/practice/s/:id" element={<PracticeRoom />} />
        <Route path="/practice/s/:id/review" element={<ReviewView />} />
        <Route path="/imagine" element={<ImagineStudio />} />
        <Route path="/animate" element={<AnimateStudio />} />
        <Route path="/look" element={<LookStudio />} />
        <Route path="/sing" element={<SingStudio />} />
        <Route path="/sound" element={<SoundStudio />} />
        <Route path="/enhance" element={<EnhanceTool />} />
        <Route path="/cutout" element={<CutoutTool />} />
        <Route path="/clean" element={<CleanTool />} />
        <Route path="/revoice" element={<RevoicePage />} />
        <Route path="/sculpt" element={<SculptTool />} />
        <Route path="/restyle" element={<RestylePage />} />
        <Route path="/dress" element={<DressPage />} />
        <Route path="/relight" element={<RelightPage />} />
        <Route path="/present" element={<PresentHome />} />
        <Route path="/present/quick" element={<QuickClipStudio />} />
        <Route path="/present/new" element={<PresentStudio />} />
        <Route path="/present/:clipId" element={<ClipResult />} />
        <Route path="/ask" element={<AskView />} />
        <Route path="/ask/t/:threadId" element={<AskView />} />
        <Route path="/talk" element={<TalkView />} />
        <Route path="/studios" element={<StudiosView />} />
        <Route path="/studios/memoir" element={<MemoirHome />} />
        <Route path="/studios/memoir/record" element={<MemoirRecord />} />
        <Route path="/studios/memoir/legacy" element={<MemoirLegacySettings />} />
        <Route path="/studios/memoir/:chapterId" element={<MemoirChapter />} />
        <Route path="/studios/storybook" element={<StorybookStudio />} />
        <Route path="/studios/dub" element={<DubStudio />} />
          <Route path="/studios/music-video" element={<MusicVideoStudio />} />
          <Route path="/studios/tabletop" element={<TabletopStudio />} />
          <Route path="/studios/storyboard" element={<StoryboardStudio />} />
          <Route path="/studios/archive" element={<ArchiveStudio />} />
          <Route path="/studios/audio-description" element={<AudioDescriptionStudio />} />
          <Route path="/studios/karaoke" element={<KaraokeStudio />} />
          <Route path="/studios/exhibit" element={<ExhibitStudio />} />
          <Route path="/studios/shorts" element={<ShortsStudio />} />
          <Route path="/studios/documentary" element={<DocumentaryStudio />} />
          <Route path="/studios/visual-novel" element={<VisualNovelStudio />} />
          <Route path="/studios/language" element={<LanguageStudio />} />
          <Route path="/studios/briefing" element={<BriefingStudio />} />
          <Route path="/studios/provenance" element={<MediaDeskStudio />} />
          <Route path="/studios/access" element={<AccessStudio />} />
          <Route path="/studios/lookbook" element={<LookbookStudio />} />
          <Route path="/studios/campaign" element={<CampaignStudio />} />
          <Route path="/studios/live-show" element={<LiveShowStudio />} />
          <Route path="/studios/venue" element={<VenueStudio />} />
          <Route path="/studios/puppet" element={<PuppetStudio />} />
          <Route path="/studios/choreo" element={<ChoreoStudio />} />
        <Route path="/studios/lesson" element={<LessonStudio />} />
        <Route path="/studios/podcast" element={<PodcastStudio />} />
        <Route path="/studios/docent" element={<DocentStudio />} />
        <Route path="/studios/care" element={<CareRunner />} />
        <Route path="/tools" element={<OtherToolsView />} />
        <Route path="/kitchen" element={<KitchenPage />} />
        <Route path="/tools/scan" element={<ScanToolPage />} />
        <Route path="/tools/verify" element={<VerifyToolPage />} />
        <Route path="/tools/scribe" element={<ScribeToolPage />} />
        <Route path="/tools/mirror" element={<MirrorToolPage />} />
        <Route path="/tools/gesture" element={<GestureToolPage />} />
        <Route path="/tools/diagram" element={<DiagramToolPage />} />
        <Route path="/tools/vector" element={<VectorToolPage />} />
        <Route path="/tools/mix-master" element={<MixMasterToolPage />} />
        <Route path="/tools/sense" element={<SenseToolPage />} />
        <Route path="/library" element={<LibraryView />} />
        <Route path="/settings" element={<SettingsLayout />} />
        <Route path="/settings/:section" element={<SettingsLayout />} />
        <Route path="/labs" element={<LabsLayout />} />
      </Route>
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
