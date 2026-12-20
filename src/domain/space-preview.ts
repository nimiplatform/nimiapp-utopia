import type { NimiLifeSpaceSnapshot } from '@nimiplatform/sdk/app';

export type SpacePreviewBasis = Pick<NimiLifeSpaceSnapshot, 'revision' | 'habitatActivationId' | 'contentDigest'>;

export function captureSpacePreview({ revision, habitatActivationId, contentDigest }: SpacePreviewBasis): SpacePreviewBasis {
  return Object.freeze({ revision, habitatActivationId, contentDigest });
}

export function spacePreviewMatches(basis: SpacePreviewBasis, current: SpacePreviewBasis | null): boolean {
  return current !== null && basis.revision === current.revision
    && basis.habitatActivationId === current.habitatActivationId && basis.contentDigest === current.contentDigest;
}
