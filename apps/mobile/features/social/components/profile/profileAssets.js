/* Artwork of the profile redesign (transparent webp, cropped). */
export const PROFILE_ASSETS = {
  cardBackground: require('../../../../assets/images/profile/card_bg.webp'),
  energyGlow: require('../../../../assets/images/profile/energy_glow.webp'),
  growPointsPin: require('../../../../assets/images/profile/grow_points_pin.webp'),
  seedsTab: require('../../../../assets/images/profile/tab_seeds.webp'),
};

/* Card artwork by card key, with the aspect ratio (width / height) of each image. */
export const SHOWCASE_ARTWORK = {
  goal: { source: require('../../../../assets/images/profile/icon_target.webp'), ratio: 240 / 232 },
  achievements: { source: require('../../../../assets/images/profile/icon_trophy.webp'), ratio: 240 / 216 },
  recommendations: { source: require('../../../../assets/images/profile/icon_book.webp'), ratio: 240 / 157 },
};

export const ENERGY_GLOW_RATIO = 900 / 195;
export const GROW_POINTS_PIN_RATIO = 192 / 234;
export const SEEDS_TAB_RATIO = 120 / 103;
