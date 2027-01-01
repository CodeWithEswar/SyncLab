export type CaseStudyKind = 'showcase' | 'requested' | 'supplement' | 'mobile';
export type CaseStudyVerificationStatus = 'PASS' | 'FAIL' | 'INCONCLUSIVE' | 'BLOCKED';

export interface CaseStudyCue {
  readonly id: string;
  readonly startSec: number;
  readonly endSec: number;
  readonly text: string;
}

export interface CaseStudyChapter {
  readonly id: string;
  readonly title: string;
  readonly startSec: number;
  readonly endSec: number;
  readonly timeLabel: string;
}

export interface CaseStudyItem {
  readonly id: string;
  readonly slug: string;
  readonly title: string;
  readonly category: string;
  readonly kind: string;
  readonly description: string;
  readonly engineeringProblem: string;
  readonly demonstratedSolution: readonly string[];
  readonly verifiedOutcome: string;
  readonly limitations: string;
  readonly modules: readonly string[];
  readonly algorithms: readonly string[];
  readonly durationSec: number;
  readonly durationLabel: string;
  readonly bytes: number;
  readonly sha256: string;
  readonly resolution: string;
  readonly codec: string;
  readonly fps: number;
  readonly videoPath: string;
  readonly thumbnailPath: string;
  readonly captionsPath: string;
  readonly captionsSrtPath?: string;
  readonly narrationTxtPath?: string;
  readonly transcriptJsonPath?: string;
  readonly hasAudio?: boolean;
  readonly ttsProvider?: string;
  readonly voice?: string;
  readonly loudnessLufs?: number | null;
  readonly humanListeningReview?: 'PENDING' | 'APPROVED' | 'NEEDS_REVISION';
  readonly subtitleCuesCount: number;
  readonly recordingDate: string;
  readonly applicationCommit: string;
  readonly executionScope: string;
  readonly verificationStatus: CaseStudyVerificationStatus;
  readonly mediaStatus: 'PASS' | 'FAIL';
  readonly evidencePaths: readonly string[];
  readonly chapters: readonly CaseStudyChapter[];
  readonly cues: readonly CaseStudyCue[];
}

export interface BlockedCaseStudy {
  readonly id: string;
  readonly title: string;
  readonly status: string;
  readonly reason: string;
}

export interface CaseStudiesManifestData {
  readonly applicationCommit: string;
  readonly recordingDate: string;
  readonly environment: Readonly<Record<string, string>>;
  readonly blocked: readonly BlockedCaseStudy[];
  readonly items: readonly CaseStudyItem[];
}

export interface CaseStudyPlaybackProgress {
  readonly slug: string;
  readonly positionSec: number;
  readonly completed: boolean;
  readonly updatedAt: string;
}
