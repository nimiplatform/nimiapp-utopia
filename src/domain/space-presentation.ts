import type { NimiLifeSpaceFrame, NimiLifeSpaceSnapshot } from '@nimiplatform/sdk/app';

// Artwork belongs to the scroll. Other Apps can use different place kinds.
export const ARCHETYPE_LABELS = {
  lookout: '观景台',
  workshop: '手作坊',
  garden: '园圃',
  waterside: '水畔',
  hearth: '暖炉室',
  library: '书阁',
  courtyard: '庭院',
  shelter: '静舍',
} as const;

export type HabitatPlaceArchetype = keyof typeof ARCHETYPE_LABELS;

export function hasPlaceArtwork(kind: string): kind is HabitatPlaceArchetype {
  return Object.hasOwn(ARCHETYPE_LABELS, kind);
}

// User packs may also use this habitat ID. Only the Runtime's original
// activation and its exact English labels belong to the built-in home.
export function isDefaultHome(habitatId: string, activationId: string): boolean {
  return habitatId === 'nimi.life.home' && activationId === 'habact_default_home';
}

function homeTitle(title: string) {
  return title === 'Home' ? '伙伴小居' : title;
}

function homePlace(id: string, label: string) {
  if (id === 'personal-quarter' && label === 'Private room') return '自己的房间';
  if (id === 'commons' && label === 'Common room') return '起居室';
  return label;
}

function homeActivity(id: string, label: string) {
  if (id === 'rest' && label === 'Rest') return '休息';
  if (id === 'spend-time' && label === 'Free time') return '自由活动';
  if (id === 'meet' && label === 'Meet') return '相聚';
  return label;
}

function presentFrame(frame: NimiLifeSpaceFrame | null): NimiLifeSpaceFrame | null {
  if (!frame || !isDefaultHome(frame.habitatId, frame.habitatActivationId)) return frame;
  return {
    ...frame,
    habitatTitle: homeTitle(frame.habitatTitle),
    placeLabel: homePlace(frame.placeId, frame.placeLabel),
    title: homeActivity(frame.activityId, frame.title),
  };
}

// Each journal entry identifies its own activation. Relocation summaries
// have no activation ID, so their recorded titles are retained verbatim.
export function presentLifeSpace(snapshot: NimiLifeSpaceSnapshot): NimiLifeSpaceSnapshot {
  const { habitat } = snapshot;
  return {
    ...snapshot,
    habitat: !isDefaultHome(habitat.habitatId, snapshot.habitatActivationId) ? habitat : {
      ...habitat,
      title: homeTitle(habitat.title),
      backdropSummary: habitat.backdropSummary === 'A place for time alone or with companions.'
        ? '伙伴可以在自己的房间休息，也可以在起居室与大家相聚。'
        : habitat.backdropSummary,
      personalQuarter: { ...habitat.personalQuarter, name: homePlace(habitat.personalQuarter.id, habitat.personalQuarter.name) },
      places: habitat.places.map(place => ({ ...place, name: homePlace(place.id, place.name) })),
      activities: habitat.activities.map(activity => ({ ...activity, name: homeActivity(activity.id, activity.name) })),
    },
    residents: snapshot.residents.map(resident => ({
      ...resident,
      current: presentFrame(resident.current),
      recent: presentFrame(resident.recent),
      next: presentFrame(resident.next),
    })),
    sharedActivities: snapshot.sharedActivities.map(activity =>
      !isDefaultHome(activity.habitatId, activity.habitatActivationId) ? activity : {
        ...activity,
        habitatTitle: homeTitle(activity.habitatTitle),
        placeLabel: homePlace(activity.placeId, activity.placeLabel),
        activityLabel: homeActivity(activity.activityId, activity.activityLabel),
      }),
  };
}
