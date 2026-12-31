import { AnimatePresence, motion } from 'framer-motion';
import { BuildIllustration } from './illustrations/BuildIllustration';
import { RecoverIllustration } from './illustrations/RecoverIllustration';
import { SimulateIllustration } from './illustrations/SimulateIllustration';
import { SynchronizeIllustration } from './illustrations/SynchronizeIllustration';
import { VerifyIllustration } from './illustrations/VerifyIllustration';
import { WORKFLOW_STAGES, type WorkflowStageId } from './workflow-registry';

export interface WorkflowIllustrationProps {
  readonly activeStageId: WorkflowStageId;
  readonly isPlaying: boolean;
  readonly isReducedMotion: boolean;
}

/**
 * Borderless floating isometric stage viewport matching the clean Expo reference canvas.
 */
export function WorkflowIllustration({
  activeStageId,
  isPlaying,
  isReducedMotion,
}: WorkflowIllustrationProps) {
  const activeStage = WORKFLOW_STAGES.find((s) => s.id === activeStageId) ?? WORKFLOW_STAGES[0];
  const label = activeStage?.illustrationLabel ?? 'SyncLab workflow illustration';

  const renderStage = () => {
    switch (activeStageId) {
      case 'build':
        return (
          <BuildIllustration playing={isPlaying} reducedMotion={isReducedMotion} label={label} />
        );
      case 'simulate':
        return (
          <SimulateIllustration playing={isPlaying} reducedMotion={isReducedMotion} label={label} />
        );
      case 'synchronize':
        return (
          <SynchronizeIllustration
            playing={isPlaying}
            reducedMotion={isReducedMotion}
            label={label}
          />
        );
      case 'recover':
        return (
          <RecoverIllustration playing={isPlaying} reducedMotion={isReducedMotion} label={label} />
        );
      case 'verify':
        return (
          <VerifyIllustration playing={isPlaying} reducedMotion={isReducedMotion} label={label} />
        );
    }
  };

  return (
    <div className="relative flex aspect-[560/460] w-full max-w-[520px] min-w-0 items-center justify-center lg:max-h-[448px]">
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={activeStageId}
          initial={isReducedMotion ? { opacity: 1 } : { opacity: 0.2, scale: 0.985 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={isReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.99 }}
          transition={{ duration: isReducedMotion ? 0 : 0.24, ease: [0.16, 1, 0.3, 1] }}
          className="flex h-full w-full items-center justify-center"
        >
          {renderStage()}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
