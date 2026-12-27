import type { RoleAttack } from './roles';

export interface SpellTheme {
  id: string;
  name: string;
  attack: Pick<RoleAttack, 'name' | 'damageType'>; // for casters whose ranged attack is magic
  spells: readonly string[]; // promoted from the general spell pools
  onlyThemed?: Readonly<Partial<Record<number, readonly string[]>>>; // extra spells by level for this theme's full casters, whatever their spell list
}

export const SPELL_THEMES: readonly SpellTheme[] = [
  {
    id: 'acid', name: 'Acid', attack: { name: 'Acid Bolt', damageType: 'Acid' },
    spells: [
      'Acid Splash', 'Primal Savagery', 'Grease', "Tasha's Caustic Brew", 'Glistening Barb', 'Melting Glob',
      "Caius' Caustic Quarrel", "Dragon's Breath", 'Acidic Pit', 'Stinking Cloud', 'Hunger of Hadar', 'Imbue Element',
      'Vitriolic Sphere', 'Sickening Radiance', 'Acid Rain', 'Cloudkill', 'Prismatic Spray', 'Prismatic Wall', 'Absorb Elements',
      'Chromatic Orb', 'Conjure Minor Elementals'
    ],
    onlyThemed: {
      0: ['Acid Splash', 'Primal Savagery'],
      1: ['Glistening Barb', 'Melting Glob', 'Grease'],
      2: ["Dragon's Breath", "Caius' Caustic Quarrel"],
      3: ['Acidic Pit', 'Imbue Element'],
      4: ['Vitriolic Sphere'],
      5: ['Acid Rain']
    }
  },
  {
    id: 'cold', name: 'Cold', attack: { name: 'Frost Bolt', damageType: 'Cold' },
    spells: [
      'Ray of Frost', 'Frostbite', 'Elementalism', 'Armor of Agathys', 'Frost Shuriken', 'Frost Fingers', 'Flash Freeze',
      'Fog Cloud', "Rime's Binding Ice", 'Crystalline Shield', 'Wall of Water', "Dragon's Breath", 'Sleet Storm',
      'Hunger of Hadar', 'Imbue Element', 'Ice Storm', 'Fire Shield', 'Cone of Cold', 'Conjure Elemental',
      "Otiluke's Freezing Sphere", 'Wall of Ice', 'Shape Water', "Caius' Blizzard Barrage", 'Absorb Elements', 'Chromatic Orb',
      'Conjure Minor Elementals'
    ],
    onlyThemed: {
      0: ['Ray of Frost'],
      2: ["Dragon's Breath", "Caius' Blizzard Barrage"],
      3: ['Imbue Element']
    }
  },
  {
    id: 'death', name: 'Death', attack: { name: 'Withering Bolt', damageType: 'Necrotic' },
    spells: [
      'Chill Touch', 'Toll the Dead', 'Memento Mori', 'Decaying Touch', 'False Life', 'Hex', 'Inflict Wounds', 'Wrathful Smite',
      'Eldritch Rift', 'Minor Drain', 'Crippling Agony', 'Wither and Bloom', 'Ray of Enfeeblement', 'Blindness/Deafness',
      'Vampiric Touch', 'Bestow Curse', 'Summon Undead', 'Blight', 'Devour Shadow', 'Death Ward', 'Cloudkill', 'Circle of Death',
      'Harm', 'Eyebite', 'Summon Fiend', 'Spirit Guardians'
    ],
    onlyThemed: {
      0: ['Chill Touch', 'Toll the Dead'],
      1: ['Inflict Wounds', 'False Life', 'Hex'],
      2: ['Corpse Burst', 'Ray of Enfeeblement'],
      3: ['Summon Undead'],
      5: ['Contagion'],
      6: ['Defile Healing', 'Summon Fiend'],
      7: ['Death Beam'],
      9: ['Power Word Kill']
    }
  },
  {
    id: 'fire', name: 'Fire', attack: { name: 'Fire Blast', damageType: 'Fire' },
    spells: [
      'Fire Bolt', 'Produce Flame', 'Elementalism', 'Burning Hands', 'Hellish Rebuke', 'Searing Smite', 'Scorching Ray',
      'Flaming Sphere', 'Flame Blade', 'Heat Metal', 'Searing Shackles', "Dragon's Breath", 'Fireball', 'Fire Cyclone',
      'Imbue Element', 'Wall of Fire', 'Fire Shield', 'Holy Flame', 'Conjure Elemental', 'Delayed Blast Fireball',
      'Rain of Fire', 'Incendiary Cloud', 'Meteor Swarm', 'Control Flames', "Caius' Searing Stream", 'Flaming Crescendo',
      'Burning Stride', 'Become Fire', 'Pyrotechnics', "Melf's Minute Meteors", 'Immolation', 'Absorb Elements',
      'Chromatic Orb', 'Conjure Minor Elementals', 'Summon Elemental'
    ],
    onlyThemed: {
      1: ['Burning Hands', 'Hellish Rebuke'],
      3: ['Imbue Element', 'Fire Cyclone']
    }
  },
  {
    id: 'glamour', name: 'Glamour', attack: { name: 'Fey Spark', damageType: 'Radiant' },
    spells: [
      'Friends', 'Vicious Mockery', 'Starry Wisp', 'Charm Person', 'Faerie Fire', 'Sleep', "Tasha's Hideous Laughter", 'Command',
      'Calm Emotions', 'Moonbeam', 'Suggestion', 'Stoke Fury', 'Hypnotic Pattern', 'Summon Fey', "Dryad's Kiss", 'Charm Monster',
      'Bewilder', 'Fount of Moonlight', 'Dominate Person', 'Mass Suggestion', 'Conjure Fey', "Otto's Irresistible Dance",
      'Power Word Fortify', 'Dominate Monster', 'Minor Illusion'
    ],
    onlyThemed: {
      0: ['Friends', 'Vicious Mockery'],
      2: ['Captivate'],
      3: ['Hypnotic Pattern'],
      4: ['Compulsion'],
      5: ["Yolande's Regal Presence"],
      8: ['Glibness']
    }
  },
  {
    id: 'holy', name: 'Holy', attack: { name: 'Radiant Flame', damageType: 'Radiant' },
    spells: [
      'Light', 'Dancing Lights', 'Sacred Flame', 'Word of Radiance', 'Guidance', 'Bless', 'Guiding Bolt', 'Divine Smite',
      'Healing Word', 'Shield of Faith', 'Sanctuary', 'Protection from Evil and Good', 'Spiritual Weapon', 'Shining Smite', 'Aid',
      'Moonbeam', 'Daylight', 'Spirit Guardians', 'Beacon of Hope', 'Blinding Smite', "Crusader's Mantle", 'Mass Healing Word',
      'Guardian of Faith', 'Commandment', 'Aura of Life', 'Aura of Purity', 'Fount of Moonlight', 'Sickening Radiance',
      'Holy Flame', 'Summon Celestial', 'Circle of Power', 'Mass Cure Wounds', 'Dispel Evil and Good',
      "Jallarzi's Storm of Radiance", 'Sunbeam', 'Heal', 'Divine Word', 'Power Word Fortify', 'Conjure Celestial', 'Holy Aura',
      'Sunburst', 'Mass Heal', 'Orison of Protection', 'Personal Blessing', 'Reversal of Fortune', 'Shielding Hands',
      'Brilliance', 'Healing Spirit', 'Aegis'
    ],
    onlyThemed: {
      0: ['Sacred Flame'],
      1: ['Guiding Bolt'],
      2: ['Moonbeam'],
      4: ['Fount of Moonlight']
    }
  },
  {
    id: 'illusion', name: 'Illusion', attack: { name: 'Phantasmal Bolt', damageType: 'Psychic' },
    spells: [
      'Minor Illusion', 'Dancing Lights', 'Illusory Dart', 'Scintillating Spray', 'Prismatic Flash', 'Disguise Self',
      'Silent Image', 'Illusory Pit', 'Blade Mirage', 'Prismatic Bolt', 'Scintillating Bolt', 'Blur', 'Invisibility',
      'Lesser Image', 'Mirror Image', 'Phantasmal Force', 'Phantasmal Predator', 'Hypnotic Pattern', 'Illusory Fireball',
      'Major Image', 'Reflection of Dancing Blades', 'Greater Invisibility', 'Mirror Army', 'Phantasmal Killer', 'Divide Self',
      'Prismatic Spray', 'Project Image', 'Illusory Dragon', 'Inner World', 'Prismatic Wall', 'Weird'
    ],
    onlyThemed: {
      0: ['Illusory Dart'],
      1: ['Silent Image', 'Disguise Self', 'Illusory Pit'],
      2: ['Hallucination', 'Phantasmal Predator', 'Mirror Image', 'Invisibility'],
      3: ['Major Image', 'Hypnotic Pattern', 'Illusory Fireball'],
      4: ['Greater Invisibility', 'Mirror Army', 'Phantasmal Killer'],
      5: ['Divide Self', 'Mislead', 'Seeming'],
      6: ['Programmed Illusion'],
      8: ['Inner World']
    }
  },
  {
    id: 'mind', name: 'Mind', attack: { name: 'Mind Lance', damageType: 'Psychic' },
    spells: [
      'Mind Sliver', 'Vicious Mockery', 'Friends', 'Message', 'Charm Person', 'Command', 'Dissonant Whispers', 'Mind Ray',
      'Sleep', "Tasha's Hideous Laughter", 'Bane', 'Suggestion', 'Mind Spike', 'Phantasmal Force', 'Stoke Fury', 'Hold Person',
      'Calm Emotions', 'Fear', 'Hypnotic Pattern', 'Intellect Fortress', 'Bewilder', 'Charm Monster', "Raulothim's Psychic Lance",
      'Phantasmal Killer', 'Staggering Smite', 'Summon Aberration', 'Dominate Person', 'Synaptic Static', 'Hold Monster',
      'Mass Suggestion', "Otto's Irresistible Dance", 'Befuddlement', 'Dominate Monster', 'Power Word Stun', 'Mind Blank',
      'Weird', 'Illusory Dart', 'Cause Fear', 'Deceiving Bolt', 'Empathy', 'Feedback', 'Turn Aside', "Tasha's Mind Whip",
      'Lesser Image'
    ],
    onlyThemed: {
      0: ['Mind Sliver', 'Vicious Mockery'],
      3: ['Hypnotic Pattern'],
      4: ['Compulsion'],
      5: ['Modify Memory']
    }
  },
  {
    id: 'nature', name: 'Nature', attack: { name: 'Thorn Volley', damageType: 'Piercing' },
    spells: [
      'Druidcraft', 'Thorn Whip', 'Shillelagh', 'Primal Savagery', 'Infestation', 'Elementalism', 'Entangle',
      'Grasping Roots', 'Ensnaring Strike', 'Longstrider', 'Barkskin', 'Sprout Tree', 'Moonbeam', 'Spike Growth',
      'Summon Beast', 'Pass without Trace', 'Spider Climb', 'Web', 'Wither and Bloom', 'Conjure Animals', 'Summon Fey',
      'Fount of Moonlight', 'Grasping Vine', 'Giant Insect', 'Conjure Woodland Beings', 'Dominate Beast', 'Polymorph',
      'Insect Plague', 'Antilife Shell', 'Wall of Thorns', 'Conjure Fey', 'Animal Shapes', 'Shapechange', 'Healing Spirit',
      "Dryad's Kiss"
    ],
    onlyThemed: {
      0: ['Thorn Whip', 'Druidcraft'],
      1: ['Animal Friend'],
      2: ['Barkskin'],
      3: ["Dryad's Kiss"],
      4: ['Grasping Vine'],
      5: ['Tree Stride']
    }
  },
  {
    id: 'outsider', name: 'Outsider', attack: { name: 'Eldritch Bolt', damageType: 'Force' },
    spells: [
      'Mind Sliver', 'Minor Illusion', 'Eldritch Rift', 'Dissonant Whispers', 'Hex', 'Cause Fear', 'Phantasmal Force', 'Darkness',
      'Stoke Fury', 'Hunger of Hadar', 'Mutate', 'Fear', "Evard's Black Tentacles", 'Summon Aberration', 'Bewilder',
      'Synaptic Static', 'Telekinesis', 'Eyebite', 'Befuddlement', 'Dominate Monster', 'Weird'
    ],
    onlyThemed: {
      0: ['Eldritch Blast', 'Mind Sliver'],
      1: ['Eldritch Rift', 'Dissonant Whispers'],
      2: ['Phantasmal Force', 'Darkness'],
      3: ['Hunger of Hadar', 'Mutate'],
      4: ["Evard's Black Tentacles", 'Summon Aberration'],
      5: ['Synaptic Static', 'Telekinesis'],
      6: ['Eyebite']
    }
  },
  {
    id: 'poison', name: 'Poison', attack: { name: 'Venomous Bolt', damageType: 'Poison' },
    spells: [
      'Poison Spray', 'Infestation', 'Ray of Sickness', 'Seeping Venom', 'Chromatic Orb', 'Poison Dart', "Dragon's Breath",
      'Ray of Enfeeblement', 'Blindness/Deafness', 'Web', 'Lethal Dose', 'Stinking Cloud', 'Bestow Curse', 'Toxic Miasma',
      'Blight', 'Giant Insect', 'Cloudkill', 'Insect Plague', 'Harm', 'Eyebite'
    ],
    onlyThemed: {
      0: ['Poison Spray', 'Infestation'],
      1: ['Ray of Sickness', 'Seeping Venom'],
      2: ['Poison Dart', "Dragon's Breath", 'Ray of Enfeeblement', 'Protection from Poison'],
      3: ['Lethal Dose'],
      4: ['Toxic Miasma', 'Giant Insect'],
      5: ['Contagion']
    }
  },
  {
    id: 'shadow', name: 'Shadow', attack: { name: 'Shadow Bolt', damageType: 'Necrotic' },
    spells: [
      'Minor Illusion', 'Thaumaturgy', 'Umbraturgy', 'Chill Touch', 'Shadow Lash', 'Fog Cloud', 'Silent Image', 'Disguise Self',
      'Eldritch Rift', 'Shadow Bind', 'Darkness', 'Invisibility', 'Blur', 'Mirror Image', 'Shadow Blade', 'Reposition',
      'Pass without Trace', 'Silence', 'Blindness/Deafness', 'Hunger of Hadar', 'Fear', 'Major Image', 'Ethereal Stutter',
      'Gaseous Form', 'Greater Invisibility', 'Devour Shadow', "Evard's Black Tentacles", 'Phantasmal Killer', 'Eyebite',
      'Project Image', 'Etherealness', 'Illusory Dragon', 'Weird', 'Night Shard', 'Deceiving Bolt', 'Cause Fear', 'Ambush Shard',
      'Lesser Image'
    ],
    onlyThemed: {
      0: ['Umbraturgy', 'Chill Touch', 'Shadow Lash'],
      1: ['Shadow Bind'],
      3: ['Hunger of Hadar', 'Ethereal Stutter'],
      4: ['Greater Invisibility', 'Devour Shadow'],
      5: ['Dark Web of the Matriarch', 'Mislead'],
      6: ['Eyebite']
    }
  },
  {
    id: 'space', name: 'Space', attack: { name: 'Rift Bolt', damageType: 'Force' },
    spells: [
      'Force Dart', 'Magic Missile', 'Fall', 'Dimensional Slash', 'Eldritch Rift', 'Magnify Gravity', 'Gravity Pulse',
      'Reposition', 'Fling', 'Force Spray', 'Instant Counter', 'Spirit Echo', 'Ethereal Stutter', 'Thunder Step', 'Pulse Wave',
      'Dimension Door', 'Gravity Sinkhole', 'Spatial Compression', 'Banishing Smite', "Bigby's Hand", 'Steel Wind Strike',
      'Telekinesis', 'Wall of Force', 'Arcane Gate', 'Disintegrate', 'Etherealness', 'Reverse Gravity', 'Mage Hand'
    ],
    onlyThemed: {
      0: ['Force Dart'],
      1: ['Force Push', 'Magnify Gravity', 'Gravity Pulse'],
      2: ['Reposition', 'Force Spray'],
      3: ['Ethereal Stutter', 'Pulse Wave', 'Thunder Step'],
      4: ['Banishment', 'Dimension Door', 'Spatial Compression'],
      5: ['Telekinesis', 'Wall of Force'],
      6: ['Arcane Gate'],
      7: ['Teleport', 'Plane Shift', 'Forcecage'],
      8: ['Maze'],
      9: ['Gate']
    }
  },
  {
    id: 'stone', name: 'Stone', attack: { name: 'Stone Shard', damageType: 'Bludgeoning' },
    spells: [
      'Mold Earth', 'Magic Stone', 'Stone Forming', 'Rock Slam', 'Lesser Earthquake', 'Create Pit', 'Stone Fist', 'Become Stone',
      'Clay Touch', 'Rock Sling', "Caius' Earthen Embrace", 'Shatter', 'Erupting Earth', 'Instant Bulwark', 'Wall of Sand',
      'Stone Pact', 'Stoneskin', 'Orbital Stones', 'Stone Coffin', 'Iron Garden', 'Wall of Stone', 'Petrify', 'Stalagmite',
      'Earthquake', 'Summon Elemental'
    ],
    onlyThemed: {
      0: ['Rock Slam'],
      1: ['Create Pit', 'Stone Fist'],
      2: ['Become Stone'],
      3: ['Instant Bulwark', 'Stone Pact'],
      4: ['Orbital Stones', 'Stone Coffin', 'Stone Shape']
    }
  },
  {
    id: 'storm', name: 'Storm', attack: { name: 'Lightning Lash', damageType: 'Lightning' },
    spells: [
      'Lightning Tendril', 'Electric Arc', 'Concussive Chord', 'Elementalism', 'Thunderclap', 'Thunderwave', 'Witch Bolt',
      'Thunderous Smite', 'Zephyr Strike', 'Fog Cloud', 'Shatter', 'Gust of Wind', 'Vacuum Pull', 'Reverberating Dash',
      'Wall of Water', "Dragon's Breath", 'Lightning Bolt', 'Call Lightning', 'Static Field', 'Thunder Step', 'Sleet Storm',
      'Imbue Element', 'Ice Storm', 'Conjure Elemental', 'Destructive Wave', 'Chain Lightning', 'Tempest', 'Gust', 'Crackle',
      'Dust Cyclone', 'Warding Wind', 'Become Wind', 'Tidal Wave', 'Storm Sphere', 'Consult the Storm', 'Maelstrom',
      'Absorb Elements', 'Chromatic Orb', 'Conjure Minor Elementals', 'Summon Elemental'
    ],
    onlyThemed: {
      2: ['Wind Wall']
    }
  },
  {
    id: 'time', name: 'Time', attack: { name: 'Temporal Jerk', damageType: 'Force' },
    spells: [
      'Hobble', 'Deja Vu', 'Expeditious Retreat', 'Reversal of Fortune', 'Temporal Stutter', 'Blur', 'Celerity', 'Hold Person',
      'Mirror Image', 'Spirit Echo', 'Time Skip', 'Ethereal Stutter', 'Haste', 'Slow', 'Time Loop', 'Hold Monster',
      'Split Timeline', 'Delayed Blast Fireball'
    ],
    onlyThemed: {
      0: ['Hobble', 'Deja Vu'],
      1: ['Expeditious Retreat', 'Temporal Stutter'],
      2: ['Time Slip', 'Time Skip'],
      3: ['Ethereal Stutter'],
      4: ['Time Loop', 'Banishment', 'Freedom of Movement'],
      5: ['Temporal Shunt'],
      6: ['Split Timeline'],
      7: ['Time Jaunt'],
      9: ['Time Dilate']
    }
  },
  {
    id: 'water', name: 'Water', attack: { name: 'Water Jet', damageType: 'Bludgeoning' },
    spells: [
      'Shape Water', 'Water Bullet', 'Ray of Frost', 'Fog Cloud', 'Crashing Wave', 'Frost Shuriken', 'Become Water',
      'Dancing Wave', 'Wall of Water', 'Reposition', 'Gust of Wind', 'Water Cannon', 'Sleet Storm', 'Tidal Wave', 'Geyser',
      'Freedom of Movement', 'Summon Elemental', 'Ice Storm', 'Maelstrom', 'Conjure Elemental', "Otiluke's Freezing Sphere",
      'Great Wave', 'Tempest'
    ],
    onlyThemed: {
      0: ['Water Bullet', 'Ray of Frost'],
      1: ['Crashing Wave'],
      2: ['Become Water', 'Dancing Wave', 'Reposition'],
      3: ['Water Cannon'],
      4: ['Geyser', 'Control Water'],
      5: ['Maelstrom'],
      6: ["Otiluke's Freezing Sphere"]
    }
  }
];

export const spellThemeById = (id?: string): SpellTheme | undefined => SPELL_THEMES.find(theme => theme.id === id);
