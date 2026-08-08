// Central source of truth for rarity odds, scoring value, and chest -> rarity odds.
// NEVER trust the client for any of these numbers - this file only exists server-side.

const RARITIES = ['COMMON', 'UNCOMMON', 'RARE', 'EPIC', 'LEGENDARY', 'MYTHIC'];

const RARITY_VALUE = {
  COMMON: 10,
  UNCOMMON: 25,
  RARE: 75,
  EPIC: 200,
  LEGENDARY: 500,
  MYTHIC: 1500
};

const RARITY_COLOR = {
  COMMON: '#b7b7b7',
  UNCOMMON: '#4caf50',
  RARE: '#3d8bff',
  EPIC: '#b24bff',
  LEGENDARY: '#ffb020',
  MYTHIC: '#ff3d6e'
};

// Odds per chest tier. Numbers are weights, not percentages - they get normalized.
const CHEST_TYPES = {
  wooden: {
    label: 'Wooden Chest',
    weights: { COMMON: 70, UNCOMMON: 25, RARE: 5, EPIC: 0, LEGENDARY: 0, MYTHIC: 0 }
  },
  silver: {
    label: 'Silver Chest',
    weights: { COMMON: 40, UNCOMMON: 40, RARE: 17, EPIC: 3, LEGENDARY: 0, MYTHIC: 0 }
  },
  golden: {
    label: 'Golden Chest',
    weights: { COMMON: 15, UNCOMMON: 30, RARE: 35, EPIC: 17, LEGENDARY: 3, MYTHIC: 0 }
  },
  epic: {
    label: 'Epic Chest',
    weights: { COMMON: 0, UNCOMMON: 10, RARE: 30, EPIC: 40, LEGENDARY: 18, MYTHIC: 2 }
  },
  mythic: {
    label: 'Mythic Chest',
    weights: { COMMON: 0, UNCOMMON: 0, RARE: 10, EPIC: 30, LEGENDARY: 40, MYTHIC: 20 }
  }
};

const LOOT_NAMES = {
  COMMON: ['Copper Coin Pile', 'Rusty Trinket', 'Worn Pouch'],
  UNCOMMON: ['Silver Coin Stack', 'Jade Bead', 'Traveler Charm'],
  RARE: ['Sapphire Shard', 'Ranger Emblem', 'Gilded Compass'],
  EPIC: ['Phoenix Feather', 'Ancient Rune', 'Crystal Heart'],
  LEGENDARY: ['Dragon Scale', 'Kings Signet', 'Storm Core'],
  MYTHIC: ['Eclipse Relic', 'Voidstone', 'Genesis Crown']
};

function rollRarity(chestType) {
  const table = CHEST_TYPES[chestType] || CHEST_TYPES.wooden;
  const weights = table.weights;
  const total = Object.values(weights).reduce((a, b) => a + b, 0);
  let roll = Math.random() * total;
  for (const rarity of RARITIES) {
    const w = weights[rarity] || 0;
    if (roll < w) return rarity;
    roll -= w;
  }
  return 'COMMON';
}

function rollLoot(chestType, valueMultiplier = 1) {
  const rarity = rollRarity(chestType);
  const names = LOOT_NAMES[rarity];
  const name = names[Math.floor(Math.random() * names.length)];
  const value = Math.round(RARITY_VALUE[rarity] * valueMultiplier);
  return { rarity, name, value, color: RARITY_COLOR[rarity] };
}

module.exports = { RARITIES, RARITY_VALUE, RARITY_COLOR, CHEST_TYPES, rollLoot };
