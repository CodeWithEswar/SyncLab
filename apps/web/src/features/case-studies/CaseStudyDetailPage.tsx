import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import {
  Alert,
  Badge,
  Button,
  Card,
  CopyableValue,
  EmptyState,
  Icon,
  Input,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  cn,
} from '@synclab/ui';
import { PageLayout } from '../../layouts/page-layout/PageLayout';
import { CaseStudyChapters } from './CaseStudyChapters';
import { CaseStudyVideoPlayer, type CaseStudyVideoPlayerHandle } from './CaseStudyVideoPlayer';
import {
  formatBytesMiB,
  formatTimeSeconds,
  getAdjacentCaseStudies,
  getCaseStudyBySlug,
  getRelatedCaseStudies,
  getResourcesForCaseStudy,
  loadLocalPlaybackProgress,
  resolveCaseStudyMediaUrl,
  saveLocalPlaybackProgress,
} from './case-studies-api';
import type { CaseStudyChapter, CaseStudyItem } from './types';

function verificationTone(status: CaseStudyItem['verificationStatus']) {
  if (status === 'PASS') return 'success' as const;
  if (status === 'FAIL') return 'danger' as const;
  return 'warning' as const;
}

export default function CaseStudyDetailPage() {
  const { slug } = useParams();
  const [searchParams] = useSearchParams();
  const playerRef = useRef<CaseStudyVideoPlayerHandle | null>(null);

  const study = useMemo(() => getCaseStudyBySlug(slug), [slug]);
  const [currentTimeSec, setCurrentTimeSec] = useState(0);
  const [activeTab, setActiveTab] = useState('overview');
  const [transcriptQuery, setTranscriptQuery] = useState('');

  // Preserve list filters when returning to Case Studies Studio.
  const backSearch = searchParams.toString();
  const backTo = backSearch ? `/case-studies?${backSearch}` : '/case-studies';

  const savedProgress = useMemo(() => {
    if (!study) return undefined;
    return loadLocalPlaybackProgress()[study.slug];
  }, [study]);

  useEffect(() => {
    setCurrentTimeSec(0);
    setActiveTab('overview');
    setTranscriptQuery('');
  }, [slug]);

  const activeChapterId = useMemo(() => {
    if (!study || study.chapters.length === 0) return null;
    let current = study.chapters[0]?.id ?? null;
    for (const ch of study.chapters) {
      if (currentTimeSec >= ch.startSec - 0.15) {
        current = ch.id;
      } else {
        break;
      }
    }
    return current;
  }, [currentTimeSec, study]);

  const filteredCues = useMemo(() => {
    if (!study) return [];
    const q = transcriptQuery.trim().toLowerCase();
    if (!q) return study.cues;
    return study.cues.filter((cue) => cue.text.toLowerCase().includes(q));
  }, [study, transcriptQuery]);

  const handleSelectChapter = useCallback((chapter: CaseStudyChapter) => {
    playerRef.current?.seekTo(chapter.startSec, { autoPlay: false });
    setCurrentTimeSec(chapter.startSec);
  }, []);

  const handleProgressPersist = useCallback(
    (positionSec: number, completed: boolean) => {
      if (!study) return;
      saveLocalPlaybackProgress({
        slug: study.slug,
        positionSec,
        completed,
        updatedAt: new Date().toISOString(),
      });
    },
    [study],
  );

  if (!study) {
    return (
      <PageLayout variant="full" className="gap-4 px-3 py-6 sm:px-6">
        <EmptyState
          icon="book"
          title="Case study not found"
          description="This recording slug does not match a published, media-validated workflow in SyncLab."
          primaryAction={
            <Button asChild size="sm">
              <Link to="/case-studies">Back to Case Studies</Link>
            </Button>
          }
        />
      </PageLayout>
    );
  }

  const { previous, next } = getAdjacentCaseStudies(study.slug);
  const related = getRelatedCaseStudies(study, 3);
  const resources = getResourcesForCaseStudy(study);
  const videoUrl = resolveCaseStudyMediaUrl(study.videoPath);
  const posterUrl = resolveCaseStudyMediaUrl(study.thumbnailPath);
  const captionsUrl = resolveCaseStudyMediaUrl(study.captionsPath);

  return (
    <PageLayout
      variant="full"
      className="mx-auto w-full max-w-[1440px] gap-5 px-3 py-4 sm:px-6 sm:py-6"
    >
      {/* Top navigation & compact header */}
      <div className="flex flex-col gap-3">
        <div className="flex flex-nowrap items-center justify-between gap-2">
          <Button asChild variant="ghost" size="sm" className="-ml-2 h-8 px-2 text-xs">
            <Link to={backTo}>
              <Icon name="arrowLeft" size={14} />
              Case Studies
            </Link>
          </Button>
          <div className="flex shrink-0 items-center gap-1.5">
            <Badge tone={verificationTone(study.verificationStatus)} size="compact" dot>
              {study.verificationStatus === 'PASS' ? 'Verified' : study.verificationStatus}
            </Badge>
            <Popover>
              <PopoverTrigger asChild>
                <Button
                  variant="icon"
                  size="compact"
                  aria-label="Recording metadata details"
                  className="size-6 min-h-0 rounded-full p-0 text-[var(--foreground-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]"
                >
                  <Icon name="info" size={13} />
                </Button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-80 space-y-2 p-3.5 text-xs">
                <p className="font-semibold text-[var(--foreground)]">Media & progress boundary</p>
                <p className="leading-relaxed text-[var(--foreground-muted)]">
                  Recorded on {study.recordingDate} from commit{' '}
                  <span className="font-mono">{study.applicationCommit.slice(0, 7)}</span>. Playback
                  progress is saved in this browser only — not synced across devices.
                </p>
              </PopoverContent>
            </Popover>
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="neutral" size="compact" className="font-mono">
              {study.id}
            </Badge>
            <span className="text-xs text-[var(--foreground-muted)]">{study.category}</span>
            <span aria-hidden="true" className="text-xs text-[var(--foreground-subtle)]">
              ·
            </span>
            <span className="font-mono text-xs text-[var(--foreground-muted)] tabular-nums">
              {study.durationLabel}
            </span>
            <span
              aria-hidden="true"
              className="hidden text-xs text-[var(--foreground-subtle)] sm:inline"
            >
              ·
            </span>
            <span className="hidden font-mono text-xs text-[var(--foreground-muted)] sm:inline">
              {study.resolution} · {study.fps} fps
            </span>
          </div>
          <h1 className="text-xl font-bold tracking-[-0.02em] text-balance text-[var(--foreground)] sm:text-2xl">
            {study.title}
          </h1>
          {study.modules.length > 0 || study.algorithms.length > 0
            ? (() => {
                const totalTags = study.modules.length + study.algorithms.length;
                const mobileOverflow = Math.max(0, totalTags - Math.min(2, study.modules.length));
                const desktopOverflow = Math.max(0, totalTags - Math.min(3, study.modules.length));
                return (
                  <div className="flex min-w-0 flex-nowrap items-center gap-1.5 overflow-hidden pt-0.5">
                    {study.modules.slice(0, 2).map((mod) => (
                      <Badge key={mod} tone="neutral" size="compact" className="shrink-0">
                        {mod}
                      </Badge>
                    ))}
                    {study.modules.slice(2, 3).map((mod) => (
                      <Badge
                        key={mod}
                        tone="neutral"
                        size="compact"
                        className="hidden shrink-0 sm:inline-flex"
                      >
                        {mod}
                      </Badge>
                    ))}
                    {mobileOverflow > 0 ? (
                      <Popover>
                        <PopoverTrigger asChild>
                          <Button
                            variant="ghost"
                            size="compact"
                            aria-label="View all modules and algorithms"
                            className={cn(
                              'h-6 shrink-0 rounded-full border border-[var(--border)] bg-[var(--sidebar)] px-2 font-mono text-[11px] text-[var(--foreground-muted)] hover:border-[var(--border-strong)] hover:text-[var(--foreground)]',
                              desktopOverflow === 0 && 'sm:hidden',
                            )}
                          >
                            <span className="sm:hidden">+{mobileOverflow}</span>
                            {desktopOverflow > 0 ? (
                              <span className="hidden sm:inline">+{desktopOverflow}</span>
                            ) : null}
                          </Button>
                        </PopoverTrigger>
                        <PopoverContent
                          align="start"
                          className="w-72 max-w-[calc(100vw-2rem)] space-y-3 p-3.5"
                        >
                          {study.modules.length > 0 ? (
                            <div className="space-y-1.5">
                              <p className="text-[11px] font-semibold tracking-[0.02em] text-[var(--foreground-muted)] uppercase">
                                Modules
                              </p>
                              <div className="flex flex-wrap gap-1.5">
                                {study.modules.map((mod) => (
                                  <Badge key={mod} tone="neutral" size="compact">
                                    {mod}
                                  </Badge>
                                ))}
                              </div>
                            </div>
                          ) : null}
                          {study.algorithms.length > 0 ? (
                            <div className="space-y-1.5">
                              <p className="text-[11px] font-semibold tracking-[0.02em] text-[var(--foreground-muted)] uppercase">
                                Algorithms
                              </p>
                              <div className="flex flex-wrap gap-1.5">
                                {study.algorithms.map((alg) => (
                                  <Badge key={alg} tone="info" size="compact">
                                    {alg}
                                  </Badge>
                                ))}
                              </div>
                            </div>
                          ) : null}
                        </PopoverContent>
                      </Popover>
                    ) : null}
                  </div>
                );
              })()
            : null}
        </div>
      </div>

      {/* Responsive player + chapters (single player instance; panel matches player height on xl+) */}
      <div className="grid min-w-0 grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_21rem]">
        <div className="flex min-w-0 flex-col gap-3 xl:gap-0">
          <CaseStudyVideoPlayer
            ref={playerRef}
            title={study.title}
            videoUrl={videoUrl}
            posterUrl={posterUrl}
            captionsUrl={captionsUrl}
            hasAudio={Boolean(study.hasAudio)}
            initialPositionSec={savedProgress?.completed ? 0 : (savedProgress?.positionSec ?? 0)}
            durationHintSec={study.durationSec}
            onTimeChange={(t) => setCurrentTimeSec(t)}
            onProgressPersist={handleProgressPersist}
          />
          <CaseStudyChapters
            chapters={study.chapters}
            activeChapterId={activeChapterId}
            onSelectChapter={handleSelectChapter}
            mode="collapsible"
            className="xl:hidden"
          />
        </div>

        <div className="relative hidden min-h-0 xl:block">
          <CaseStudyChapters
            chapters={study.chapters}
            activeChapterId={activeChapterId}
            onSelectChapter={handleSelectChapter}
            mode="panel"
            className="absolute inset-0"
          />
        </div>
      </div>

      {/* Honest warning when recorded check failed (never disguise as PASS) */}
      {study.verificationStatus === 'FAIL' ? (
        <Alert
          tone="warning"
          title="Recorded check did not pass"
          description={`${study.verifiedOutcome} ${study.limitations}`}
        />
      ) : null}

      {/* Engineering content tabs */}
      <Tabs value={activeTab} onValueChange={setActiveTab} className="min-w-0 space-y-4">
        <TabsList aria-label="Case study sections">
          <TabsTrigger value="overview" className="shrink-0">
            Overview
          </TabsTrigger>
          <TabsTrigger value="implementation" className="shrink-0">
            Implementation
          </TabsTrigger>
          <TabsTrigger value="results" className="shrink-0">
            Results
          </TabsTrigger>
          <TabsTrigger value="resources" className="shrink-0">
            Resources
          </TabsTrigger>
          {study.cues.length > 0 ? (
            <TabsTrigger value="transcript" className="shrink-0">
              Transcript
            </TabsTrigger>
          ) : null}
        </TabsList>

        <TabsContent value="overview" className="min-w-0 space-y-4">
          <div className="grid min-w-0 grid-cols-1 gap-3 sm:gap-4 md:grid-cols-2">
            <Card className="min-w-0 space-y-2 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)] p-4 sm:p-5">
              <h2 className="text-sm font-semibold text-[var(--foreground)]">
                Engineering problem
              </h2>
              <p className="text-sm leading-relaxed break-words text-[var(--foreground-muted)]">
                {study.engineeringProblem}
              </p>
            </Card>
            <Card className="min-w-0 space-y-2 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)] p-4 sm:p-5">
              <h2 className="text-sm font-semibold text-[var(--foreground)]">Verified outcome</h2>
              <p className="text-sm leading-relaxed break-words text-[var(--foreground-muted)]">
                {study.verifiedOutcome}
              </p>
            </Card>
          </div>

          <Card className="min-w-0 space-y-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)] p-3.5 sm:p-5">
            <div className="flex flex-nowrap items-center justify-between gap-2">
              <h2 className="min-w-0 truncate text-sm font-semibold text-[var(--foreground)]">
                Demonstrated workflow
              </h2>
              <Badge tone="neutral" size="compact" className="shrink-0 font-mono tabular-nums">
                {study.demonstratedSolution.length} steps
              </Badge>
            </div>
            <ol className="grid min-w-0 grid-cols-1 gap-2">
              {study.demonstratedSolution.map((step, index) => (
                <li
                  key={`${study.id}-step-${index + 1}`}
                  className="flex min-w-0 items-start gap-2.5 rounded-[var(--radius-navigation)] border border-[var(--border)] bg-[var(--sidebar)]/40 px-2.5 py-2 text-xs leading-relaxed text-[var(--foreground-secondary)] sm:gap-3 sm:px-3"
                >
                  <span className="mt-0.5 shrink-0 font-mono text-[11px] font-semibold text-[var(--foreground-muted)] tabular-nums">
                    {String(index + 1).padStart(2, '0')}
                  </span>
                  <span className="min-w-0 flex-1 break-words">{step}</span>
                </li>
              ))}
            </ol>
            <p className="border-t border-[var(--border)] pt-3 text-xs leading-relaxed break-words text-[var(--foreground-muted)]">
              <strong className="font-semibold text-[var(--foreground)]">Limits:</strong>{' '}
              {study.limitations}
            </p>
          </Card>
        </TabsContent>

        <TabsContent value="implementation" className="min-w-0 space-y-4">
          <Card className="min-w-0 space-y-4 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)] p-3.5 sm:p-5">
            <div className="min-w-0 space-y-1">
              <h2 className="text-sm font-semibold text-[var(--foreground)]">
                Execution scope & provenance
              </h2>
              <p className="text-xs leading-relaxed break-words text-[var(--foreground-muted)]">
                {study.executionScope}
              </p>
            </div>

            <div className="grid min-w-0 grid-cols-1 gap-2.5 sm:grid-cols-2 sm:gap-3 xl:grid-cols-3">
              <div className="min-w-0 overflow-hidden rounded-[var(--radius-navigation)] border border-[var(--border)] bg-[var(--sidebar)]/40 p-3">
                <p className="text-[11px] text-[var(--foreground-muted)]">Application commit</p>
                <div className="mt-1.5 min-w-0">
                  <CopyableValue
                    value={study.applicationCommit}
                    displayValue={
                      study.applicationCommit.length > 16
                        ? `${study.applicationCommit.slice(0, 8)}…${study.applicationCommit.slice(-6)}`
                        : study.applicationCommit
                    }
                    label="commit hash"
                    className="w-full justify-between"
                  />
                </div>
              </div>
              <div className="min-w-0 overflow-hidden rounded-[var(--radius-navigation)] border border-[var(--border)] bg-[var(--sidebar)]/40 p-3">
                <p className="text-[11px] text-[var(--foreground-muted)]">Media SHA-256</p>
                <div className="mt-1.5 min-w-0">
                  <CopyableValue
                    value={study.sha256}
                    displayValue={
                      study.sha256.length > 16
                        ? `${study.sha256.slice(0, 8)}…${study.sha256.slice(-6)}`
                        : study.sha256
                    }
                    label="SHA-256 checksum"
                    className="w-full justify-between"
                  />
                </div>
              </div>
              <div className="min-w-0 rounded-[var(--radius-navigation)] border border-[var(--border)] bg-[var(--sidebar)]/40 p-3 sm:col-span-2 xl:col-span-1">
                <p className="text-[11px] text-[var(--foreground-muted)]">Recording date</p>
                <p className="mt-1.5 font-mono text-xs text-[var(--foreground)] tabular-nums">
                  {study.recordingDate}
                </p>
              </div>
            </div>

            {study.algorithms.length > 0 ? (
              <div className="min-w-0 space-y-2 border-t border-[var(--border)] pt-3">
                <h3 className="text-xs font-semibold text-[var(--foreground)]">
                  Algorithms exercised
                </h3>
                <div className="flex flex-wrap gap-1.5">
                  {study.algorithms.map((alg) => (
                    <Badge key={alg} tone="neutral" size="compact" className="whitespace-nowrap">
                      {alg}
                    </Badge>
                  ))}
                </div>
              </div>
            ) : null}
          </Card>
        </TabsContent>

        <TabsContent value="results" className="min-w-0 space-y-4">
          <Card className="min-w-0 overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)]">
            <div className="flex flex-nowrap items-center justify-between gap-2 border-b border-[var(--border)] px-4 py-3 sm:px-5">
              <h2 className="min-w-0 truncate text-sm font-semibold text-[var(--foreground)]">
                Verification & media QA evidence
              </h2>
              <Badge tone={verificationTone(study.verificationStatus)} size="compact" dot>
                {study.verificationStatus}
              </Badge>
            </div>

            {/* Mobile stacked rows (no horizontal table scrolling) */}
            <div className="divide-y divide-[var(--border)] sm:hidden">
              <div className="space-y-1.5 px-3.5 py-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="min-w-0 truncate text-xs font-medium text-[var(--foreground)]">
                    Workflow verification
                  </span>
                  <Badge
                    tone={verificationTone(study.verificationStatus)}
                    size="compact"
                    className="shrink-0"
                  >
                    {study.verificationStatus}
                  </Badge>
                </div>
                <p className="text-xs leading-relaxed break-words text-[var(--foreground-muted)]">
                  {study.verifiedOutcome}
                </p>
              </div>
              <div className="space-y-1.5 px-3.5 py-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="min-w-0 truncate text-xs font-medium text-[var(--foreground)]">
                    FFprobe media decode
                  </span>
                  <Badge tone="success" size="compact" className="shrink-0">
                    {study.mediaStatus}
                  </Badge>
                </div>
                <p className="font-mono text-xs break-words text-[var(--foreground-muted)] tabular-nums">
                  {study.resolution} · {study.codec} · {study.fps} fps ·{' '}
                  {formatBytesMiB(study.bytes)}
                </p>
              </div>
              <div className="space-y-1.5 px-3.5 py-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="min-w-0 truncate text-xs font-medium text-[var(--foreground)]">
                    Timed WebVTT captions
                  </span>
                  <Badge
                    tone={study.subtitleCuesCount > 0 ? 'success' : 'neutral'}
                    size="compact"
                    className="shrink-0"
                  >
                    {study.subtitleCuesCount > 0 ? 'Available' : 'Not recorded'}
                  </Badge>
                </div>
                <p className="font-mono text-xs text-[var(--foreground-muted)] tabular-nums">
                  {study.subtitleCuesCount} English cues
                </p>
              </div>
              {study.hasAudio ? (
                <div className="space-y-1.5 px-3.5 py-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="min-w-0 truncate text-xs font-medium text-[var(--foreground)]">
                      Voiceover narration
                    </span>
                    <Badge tone="success" size="compact" className="shrink-0">
                      {study.humanListeningReview === 'APPROVED' ? 'Approved' : 'Auto-QA'}
                    </Badge>
                  </div>
                  <p className="font-mono text-xs text-[var(--foreground-muted)] tabular-nums">
                    {study.ttsProvider} · {study.voice}
                    {typeof study.loudnessLufs === 'number'
                      ? ` · ${study.loudnessLufs.toFixed(1)} LUFS`
                      : ''}
                  </p>
                </div>
              ) : null}
            </div>

            {/* Tablet / Desktop structured table */}
            <div className="hidden overflow-x-auto sm:block">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Check</TableHead>
                    <TableHead>Value</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  <TableRow>
                    <TableCell className="text-xs font-medium whitespace-nowrap">
                      Workflow verification
                    </TableCell>
                    <TableCell className="text-xs text-[var(--foreground-muted)]">
                      {study.verifiedOutcome}
                    </TableCell>
                    <TableCell>
                      <Badge tone={verificationTone(study.verificationStatus)} size="compact">
                        {study.verificationStatus}
                      </Badge>
                    </TableCell>
                  </TableRow>
                  <TableRow>
                    <TableCell className="text-xs font-medium whitespace-nowrap">
                      FFprobe media decode
                    </TableCell>
                    <TableCell className="font-mono text-xs text-[var(--foreground-muted)]">
                      {study.resolution} · {study.codec} · {study.fps} fps ·{' '}
                      {formatBytesMiB(study.bytes)}
                    </TableCell>
                    <TableCell>
                      <Badge tone="success" size="compact">
                        {study.mediaStatus}
                      </Badge>
                    </TableCell>
                  </TableRow>
                  <TableRow>
                    <TableCell className="text-xs font-medium whitespace-nowrap">
                      Timed WebVTT captions
                    </TableCell>
                    <TableCell className="font-mono text-xs text-[var(--foreground-muted)]">
                      {study.subtitleCuesCount} English cues
                    </TableCell>
                    <TableCell>
                      <Badge
                        tone={study.subtitleCuesCount > 0 ? 'success' : 'neutral'}
                        size="compact"
                      >
                        {study.subtitleCuesCount > 0 ? 'Available' : 'Not recorded'}
                      </Badge>
                    </TableCell>
                  </TableRow>
                  {study.hasAudio ? (
                    <TableRow>
                      <TableCell className="text-xs font-medium whitespace-nowrap">
                        Voiceover narration
                      </TableCell>
                      <TableCell className="font-mono text-xs text-[var(--foreground-muted)] tabular-nums">
                        {study.ttsProvider} · {study.voice}
                        {typeof study.loudnessLufs === 'number'
                          ? ` · ${study.loudnessLufs.toFixed(1)} LUFS`
                          : ''}
                      </TableCell>
                      <TableCell>
                        <Badge tone="success" size="compact">
                          {study.humanListeningReview === 'APPROVED' ? 'Approved' : 'Auto-QA'}
                        </Badge>
                      </TableCell>
                    </TableRow>
                  ) : null}
                </TableBody>
              </Table>
            </div>
            {study.evidencePaths.length > 0 ? (
              <div className="flex flex-col items-start gap-2 border-t border-[var(--border)] px-3.5 py-3 sm:flex-row sm:flex-wrap sm:items-center sm:px-5">
                <span className="shrink-0 text-xs text-[var(--foreground-muted)]">
                  Evidence artifacts
                </span>
                <div className="flex w-full flex-wrap items-center gap-1.5 sm:w-auto sm:gap-2">
                  {study.evidencePaths.map((ev) => (
                    <a
                      key={ev}
                      href={resolveCaseStudyMediaUrl(ev)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex max-w-full items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--sidebar)] px-2.5 py-0.5 font-mono text-[11px] text-[var(--foreground-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--foreground)]"
                    >
                      <span className="truncate">{ev.split('/').pop()}</span>
                      <Icon name="externalLink" size={11} className="shrink-0" />
                    </a>
                  ))}
                </div>
              </div>
            ) : null}
          </Card>
        </TabsContent>

        <TabsContent value="resources" className="min-w-0 space-y-4">
          {(() => {
            const studioResources = resources.filter((res) => res.kind !== 'Docs');
            const docResources = resources.filter((res) => res.kind === 'Docs');
            const groups = [
              {
                id: 'studios',
                label: 'Studios & labs',
                icon: 'layers' as const,
                items: studioResources,
              },
              { id: 'docs', label: 'Documentation', icon: 'book' as const, items: docResources },
            ].filter((group) => group.items.length > 0);
            return (
              <div
                className={cn(
                  'grid min-w-0 grid-cols-1 gap-4',
                  groups.length > 1 && 'md:grid-cols-2',
                )}
              >
                {groups.map((group) => (
                  <Card
                    key={group.id}
                    className="min-w-0 overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)]"
                  >
                    <div className="flex items-center justify-between gap-2 border-b border-[var(--border)] px-4 py-2.5 sm:px-5">
                      <span className="flex min-w-0 items-center gap-2 text-xs font-semibold text-[var(--foreground)]">
                        <Icon
                          name={group.icon}
                          size={14}
                          className="shrink-0 text-[var(--foreground-muted)]"
                        />
                        <span className="truncate">{group.label}</span>
                      </span>
                      <Badge
                        tone="neutral"
                        size="compact"
                        className="shrink-0 font-mono tabular-nums"
                      >
                        {group.items.length}
                      </Badge>
                    </div>
                    <div className="divide-y divide-[var(--border)]">
                      {group.items.map((res) => (
                        <Link
                          key={res.to}
                          to={res.to}
                          className="group flex min-w-0 items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-[var(--surface-hover)]/60 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--focus-ring)] sm:px-5"
                        >
                          <div className="min-w-0 space-y-0.5">
                            <p className="truncate text-sm font-medium text-[var(--foreground)] transition-colors group-hover:text-[var(--interactive-foreground)]">
                              {res.label}
                            </p>
                            <p className="truncate font-mono text-[11px] text-[var(--foreground-muted)]">
                              {res.to}
                            </p>
                          </div>
                          <Icon
                            name="arrowRight"
                            size={14}
                            className="shrink-0 text-[var(--foreground-subtle)] transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-[var(--interactive-foreground)]"
                          />
                        </Link>
                      ))}
                    </div>
                  </Card>
                ))}
              </div>
            );
          })()}
        </TabsContent>

        {study.cues.length > 0 ? (
          <TabsContent value="transcript" className="min-w-0 space-y-3">
            <Card className="min-w-0 overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)]">
              <div className="flex flex-col gap-2 border-b border-[var(--border)] p-3 sm:flex-row sm:items-center sm:justify-between sm:px-4">
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold text-[var(--foreground)]">
                    Transcript ({filteredCues.length})
                  </span>
                  <div className="flex flex-wrap items-center gap-1">
                    <a
                      href={captionsUrl}
                      download={`${study.slug}.vtt`}
                      className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--sidebar)] px-2 py-0.5 font-mono text-[10px] text-[var(--foreground-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--foreground)]"
                    >
                      VTT
                    </a>
                    {study.captionsSrtPath ? (
                      <a
                        href={resolveCaseStudyMediaUrl(study.captionsSrtPath)}
                        download={`${study.slug}.srt`}
                        className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--sidebar)] px-2 py-0.5 font-mono text-[10px] text-[var(--foreground-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--foreground)]"
                      >
                        SRT
                      </a>
                    ) : null}
                    {study.narrationTxtPath ? (
                      <a
                        href={resolveCaseStudyMediaUrl(study.narrationTxtPath)}
                        download={`${study.slug}-transcript.txt`}
                        className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--sidebar)] px-2 py-0.5 font-mono text-[10px] text-[var(--foreground-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--foreground)]"
                      >
                        TXT
                      </a>
                    ) : null}
                  </div>
                </div>
                <div className="w-full sm:w-64">
                  <Input
                    aria-label="Search transcript"
                    placeholder="Search transcript…"
                    value={transcriptQuery}
                    onChange={(e) => setTranscriptQuery(e.target.value)}
                    className="h-8 text-xs"
                  />
                </div>
              </div>
              <div className="scrollbar-premium max-h-[26rem] divide-y divide-[var(--border)] overflow-y-auto">
                {filteredCues.length === 0 ? (
                  <p className="p-4 text-xs text-[var(--foreground-muted)]">
                    No transcript lines match “{transcriptQuery}”.
                  </p>
                ) : (
                  filteredCues.map((cue) => {
                    const active =
                      currentTimeSec >= cue.startSec - 0.15 && currentTimeSec <= cue.endSec + 0.15;
                    return (
                      <button
                        key={cue.id}
                        type="button"
                        onClick={() => {
                          playerRef.current?.seekTo(cue.startSec, { autoPlay: false });
                          setCurrentTimeSec(cue.startSec);
                        }}
                        className={cn(
                          'flex w-full min-w-0 cursor-pointer items-start gap-2.5 px-3 py-2.5 text-left text-xs transition-colors hover:bg-[var(--surface-hover)] sm:gap-3 sm:px-4',
                          active && 'bg-[var(--selected-background)]',
                        )}
                      >
                        <span className="mt-0.5 shrink-0 font-mono text-[11px] text-[var(--foreground-muted)] tabular-nums">
                          {formatTimeSeconds(cue.startSec)}
                        </span>
                        <span className="min-w-0 flex-1 leading-relaxed break-words text-[var(--foreground-secondary)]">
                          {cue.text}
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            </Card>
          </TabsContent>
        ) : null}
      </Tabs>

      {/* Related case studies */}
      {related.length > 0 ? (
        <section aria-labelledby="related-case-studies" className="space-y-3 pt-2">
          <h2 id="related-case-studies" className="text-sm font-semibold text-[var(--foreground)]">
            Related case studies
          </h2>
          <div className="grid grid-cols-1 gap-x-4 gap-y-5 sm:grid-cols-2 lg:grid-cols-3">
            {related.map((item) => (
              <Link
                key={item.slug}
                to={`/case-studies/${encodeURIComponent(item.slug)}`}
                className="group flex min-w-0 flex-col gap-2 rounded-[var(--radius-panel)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--focus-ring)]"
              >
                <div className="relative aspect-video w-full overflow-hidden rounded-[var(--radius-panel)] border border-[var(--border)] bg-black transition-colors duration-150 group-hover:border-[var(--interactive-outline)]/70">
                  <img
                    src={resolveCaseStudyMediaUrl(item.thumbnailPath)}
                    alt={`${item.title} preview thumbnail`}
                    loading="lazy"
                    className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                  />
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/20 opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100"
                  >
                    <span className="grid size-10 place-items-center rounded-full border border-white/25 bg-black/70 text-white backdrop-blur-sm">
                      <Icon name="play" size={16} />
                    </span>
                  </span>
                  <span className="absolute top-2 left-2 rounded-full border border-white/15 bg-black/75 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white backdrop-blur-sm">
                    {item.id}
                  </span>
                  <span className="absolute right-2 bottom-2 rounded-[var(--radius-inline-code)] bg-black/80 px-1.5 py-0.5 font-mono text-[11px] leading-none font-medium text-white tabular-nums backdrop-blur-sm">
                    {item.durationLabel}
                  </span>
                </div>
                <div className="flex min-w-0 flex-col gap-1 px-0.5">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="line-clamp-2 min-w-0 text-sm leading-snug font-semibold tracking-[-0.01em] text-[var(--foreground)] transition-colors group-hover:text-[var(--interactive-foreground)]">
                      {item.title}
                    </h3>
                    <Badge
                      tone={verificationTone(item.verificationStatus)}
                      size="compact"
                      dot
                      className="mt-0.5 shrink-0"
                    >
                      {item.verificationStatus}
                    </Badge>
                  </div>
                  <p className="truncate text-xs text-[var(--foreground-muted)]">{item.category}</p>
                </div>
              </Link>
            ))}
          </div>
        </section>
      ) : null}

      {/* Previous / Next navigation */}
      <nav
        aria-label="Case study pagination"
        className="flex flex-col gap-3 border-t border-[var(--border)] pt-4 sm:flex-row sm:items-center sm:justify-between"
      >
        {previous ? (
          <Button
            asChild
            variant="secondary"
            size="sm"
            className="justify-start border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] hover:border-[var(--border-strong)] hover:bg-[var(--surface-hover)]"
          >
            <Link to={`/case-studies/${encodeURIComponent(previous.slug)}`}>
              <Icon name="arrowLeft" size={14} className="text-[var(--foreground-muted)]" />
              <span className="truncate">
                {previous.id} · {previous.title}
              </span>
            </Link>
          </Button>
        ) : (
          <span />
        )}
        {next ? (
          <Button
            asChild
            variant="secondary"
            size="sm"
            className="justify-end border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] hover:border-[var(--border-strong)] hover:bg-[var(--surface-hover)]"
          >
            <Link to={`/case-studies/${encodeURIComponent(next.slug)}`}>
              <span className="truncate">
                {next.id} · {next.title}
              </span>
              <Icon name="arrowRight" size={14} className="text-[var(--foreground-muted)]" />
            </Link>
          </Button>
        ) : null}
      </nav>
    </PageLayout>
  );
}
