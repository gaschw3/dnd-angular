import { getSortCr } from 'src/app/shared/helpers/monster/monster.utils';
import { SPELL_THEMES, spellThemeById } from './spell-themes';
import { DraftSpells, SPELL_BUCKETS, SpellBucket, SpellListId } from './types';

type CasterList = Exclude<SpellListId, 'none'>;

// what a style wants its spells for
export type SpellUse = 'close' | 'mobile' | 'ranged' | 'control' | 'support' | 'summon';

type SpellsByLevel = readonly (readonly string[])[]; // cantrips first, best picks first in each level, and the rest are there to be shuffled in

// going by feel more than by class lists, as long as healing stays out of arcane and the classic wizard blasts stay in it
// 'close' and 'mobile' stop at level 5, since only styles that cast on the side use them
export const SPELLS: Readonly<Record<SpellUse, Readonly<Record<CasterList, SpellsByLevel>>>> = {
  close: {
    arcane: [
      [
        'Blade Ward', 'Light', 'Elementalism', 'Lightning Tendril', 'Shadow Lash', 'Scintillating Spray', 'Gust',
        'Chill Touch', 'Decaying Touch', 'Primal Savagery', 'Stone Forming', 'Thunderclap', 'Friends'
      ],
      [
        'Shield', 'Expeditious Retreat', 'Armor of Agathys', 'Hellish Rebuke', 'Stone Fist', 'Blade Mirage', 'Dahlian Slicer',
        'Absorb Elements', 'Dimensional Slash', 'Eldritch Rift', 'Gravity Pulse', 'Frost Fingers', 'Crashing Wave',
        'Turn Aside', 'Thunderwave', 'False Life', 'Fog Cloud', 'Charm Person'
      ],
      [
        'Reposition', 'Mirror Image', 'Shadow Blade', 'Instant Counter', 'Crystalline Shield', 'Vacuum Pull',
        'Reverberating Dash', 'Clay Touch', "Dragon's Breath", 'Blur', 'Celerity', 'Arcane Conduit', 'Become Stone',
        'Become Fire', 'Spirit Echo', 'Dahlian Retaliation', 'Burning Stride', 'Stoke Fury', 'Gust of Wind', 'Darkness',
        'Suggestion'
      ],
      [
        'Haste', 'Ethereal Stutter', 'Blade Vortex', 'Lethal Dose', 'Mutate', 'Vampiric Touch', 'Fear',
        'Reflection of Dancing Blades', 'Protection from Energy', 'Fly', 'Hypnotic Pattern', 'Gaseous Form'
      ],
      [
        'Fire Shield', 'Stoneskin', 'Orbital Stones', 'Iron Garden', 'Greater Invisibility', 'Dimension Door',
        'Phantasmal Killer'
      ],
      ['Steel Wind Strike', 'Divide Self', 'Telekinesis', 'Hold Monster', 'Dominate Person', 'Wall of Force']
    ],
    divine: [
      [
        'Light', 'Thaumaturgy', 'Guidance', 'Resistance', 'Hobble', 'Orison of Protection', 'Word of Radiance',
        'Toll the Dead'
      ],
      [
        'Shield of Faith', 'Divine Smite', 'Searing Smite', 'Thunderous Smite', 'Personal Blessing', 'Dahlian Slicer',
        'Reversal of Fortune', 'Shielding Hands', 'Wrathful Smite', 'Inflict Wounds', 'Heroism', 'Command'
      ],
      [
        'Shining Smite', 'Spiritual Weapon', 'Magic Weapon', 'Aid', 'Iron Wind Strike', 'Celerity', 'Dahlian Retaliation',
        'Enhance Ability', 'Blindness/Deafness'
      ],
      [
        'Spirit Guardians', 'Blinding Smite', 'Aura of Vitality', "Crusader's Mantle", 'Aegis', 'Imbue Element', 'Stone Pact',
        'Protection from Energy', 'Dispel Magic'
      ],
      ['Staggering Smite', 'Death Ward', 'Freedom of Movement', 'Aura of Life', 'Aura of Purity', 'Guardian of Faith'],
      ['Banishing Smite', 'Destructive Wave', 'Circle of Power', 'Holy Flame', 'Greater Restoration']
    ],
    primal: [
      [
        'Shillelagh', 'Thorn Whip', 'Primal Savagery', 'Stone Forming', 'Decaying Touch', 'Guidance', 'Resistance', 'Hobble',
        'Druidcraft', 'Elementalism', 'Thunderclap'
      ],
      [
        'Ensnaring Strike', 'Zephyr Strike', 'Longstrider', 'Absorb Elements', 'Entangle', 'Stone Fist', 'Grasping Roots',
        'Crashing Wave', 'Dahlian Slicer', 'Blade Mirage', 'Dimensional Slash', 'Thunderwave', "Hunter's Mark", 'Fog Cloud'
      ],
      [
        'Barkskin', 'Flame Blade', 'Become Stone', 'Instant Counter', 'Crystalline Shield', 'Vacuum Pull', 'Clay Touch',
        'Magic Weapon', 'Iron Wind Strike', 'Celerity', 'Become Fire', 'Spirit Echo', 'Dahlian Retaliation',
        'Enhance Ability', 'Gust of Wind', 'Pass without Trace', 'Aid'
      ],
      [
        'Imbue Element', 'Lethal Dose', 'Mutate', 'Protection from Energy', 'Stone Pact', 'Aura of Vitality', "Dryad's Kiss",
        'Call Lightning'
      ],
      [
        'Stoneskin', 'Fire Shield', 'Orbital Stones', 'Fount of Moonlight', 'Grasping Vine', 'Freedom of Movement',
        'Expose Weakness', 'Polymorph'
      ],
      ['Antilife Shell', 'Steel Wind Strike', 'Insect Plague', 'Wall of Stone', 'Maelstrom']
    ]
  },
  mobile: {
    arcane: [
      [
        'Minor Illusion', 'Mage Hand', 'Dancing Lights', 'Umbraturgy', 'Shadow Lash', 'Friends', 'Gust', 'Illusory Dart',
        'Lightning Tendril', 'Hobble', 'Message', 'Prestidigitation', 'Vicious Mockery', 'Elementalism', 'Chill Touch'
      ],
      [
        'Expeditious Retreat', 'Fog Cloud', 'Feather Fall', 'Disguise Self', 'Fall', 'Dimensional Slash', 'Blade Mirage',
        'Shadow Bind', 'Turn Aside', 'Night Shard', 'Silent Image', 'Longstrider', 'Jump', 'Hex', 'Thunderwave',
        'Armor of Agathys', 'Dissonant Whispers', 'Hellish Rebuke'
      ],
      [
        'Reposition', 'Invisibility', 'Shadow Blade', 'Instant Counter', 'Reverberating Dash', 'Time Skip', 'Darkness',
        'Blur', 'Become Wind', 'Become Water', 'Burning Stride', 'Celerity', 'Ambush Shard', 'Mirror Image', 'Suggestion',
        'Spider Climb', 'Gust of Wind', 'Blindness/Deafness'
      ],
      [
        'Ethereal Stutter', 'Thunder Step', 'Haste', 'Fly', 'Gaseous Form', 'Reflection of Dancing Blades', 'Fear',
        'Major Image', 'Vampiric Touch', 'Hypnotic Pattern', 'Protection from Energy'
      ],
      ['Greater Invisibility', 'Dimension Door', 'Phantasmal Killer', 'Bewilder', 'Fire Shield'],
      ['Steel Wind Strike', 'Divide Self', 'Dominate Person', 'Telekinesis', 'Synaptic Static', 'Hold Monster']
    ],
    divine: [
      ['Guidance', 'Thaumaturgy', 'Resistance', 'Toll the Dead', 'Hobble', 'Light'],
      ['Sanctuary', 'Command', 'Bane', 'Deceiving Bolt', 'Shield of Faith', 'Heroism', 'Inflict Wounds', 'Cause Fear'],
      [
        'Silence', 'Blindness/Deafness', 'Enhance Ability', 'Invisibility', 'Iron Wind Strike', 'Celerity', 'Mirror Image',
        'Calm Emotions', 'Aid'
      ],
      ['Bestow Curse', 'Stone Pact', 'Fear', 'Aegis', 'Dispel Magic', 'Spirit Guardians', 'Haste'],
      ['Freedom of Movement', 'Death Ward', 'Greater Invisibility', 'Staggering Smite', 'Guardian of Faith'],
      ['Insect Plague', 'Dispel Evil and Good', 'Destructive Wave', 'Holy Flame']
    ],
    primal: [
      [
        'Druidcraft', 'Thorn Whip', 'Starry Wisp', 'Message', 'Gust', 'Hobble', 'Minor Illusion', 'Guidance', 'Produce Flame',
        'Resistance', 'Thunderclap'
      ],
      [
        'Zephyr Strike', 'Longstrider', 'Fog Cloud', 'Ensnaring Strike', 'Jump', 'Dimensional Slash', 'Absorb Elements',
        "Hunter's Mark", 'Faerie Fire', 'Thunderwave', 'Entangle'
      ],
      [
        'Pass without Trace', 'Spike Growth', 'Barkskin', 'Instant Counter', 'Silence', 'Become Wind', 'Become Water',
        'Burning Stride', 'Celerity', 'Warding Wind', 'Iron Wind Strike', 'Darkvision', 'Gust of Wind', 'Heat Metal',
        'Moonbeam', 'Spider Climb'
      ],
      ['Thunder Step', 'Sleet Storm', 'Call Lightning', 'Stone Pact', 'Gaseous Form', 'Conjure Animals', "Dryad's Kiss"],
      ['Freedom of Movement', 'Polymorph', 'Bewilder', 'Grasping Vine', 'Fire Shield', 'Greater Invisibility'],
      ['Insect Plague', 'Antilife Shell', 'Wall of Stone', 'Steel Wind Strike', 'Maelstrom']
    ]
  },
  ranged: {
    arcane: [
      [
        'Light', 'Mage Hand', 'Minor Illusion', 'Prestidigitation', 'Memento Mori', 'Force Dart', 'Deja Vu', 'Electric Arc',
        'Concussive Chord', 'Rock Slam', 'Water Bullet', 'Lightning Tendril', 'Scintillating Spray', 'Control Flames',
        'Dancing Lights', 'Fire Bolt', 'Ray of Frost', 'Frostbite', 'Magic Stone', 'Chill Touch', 'Mind Sliver', 'Acid Splash'
      ],
      [
        'Magic Missile', 'Burning Hands', 'Chromatic Orb', 'Frost Shuriken', 'Frost Fingers', "Tasha's Caustic Brew",
        'Melting Glob', 'Crashing Wave', 'Seeping Venom', 'Mind Ray', 'Temporal Stutter', 'Magnify Gravity', 'Night Shard',
        'Glistening Barb', 'Esoteric Orb', 'Minor Drain', 'Scintillating Bolt', 'Prismatic Bolt', 'Eldritch Rift',
        'Lesser Earthquake', 'Witch Bolt', 'Thunderwave', 'Ray of Sickness', 'Shield', 'Dissonant Whispers', 'Hellish Rebuke'
      ],
      [
        'Scorching Ray', 'Shatter', "Rime's Binding Ice", 'Reposition', "Caius' Caustic Quarrel", 'Poison Dart',
        'Force Spray', 'Phantasmal Predator', 'Searing Shackles', 'Wither and Bloom', 'Crackle', "Caius' Searing Stream",
        "Caius' Blizzard Barrage", 'Ambush Shard', 'Flaming Crescendo', 'Rock Sling', "Tasha's Mind Whip", 'Brilliance',
        'Mind Spike', "Dragon's Breath", 'Flaming Sphere', 'Cloud of Daggers', 'Phantasmal Force', 'Darkness'
      ],
      [
        'Fireball', 'Lightning Bolt', 'Pulse Wave', 'Water Cannon', 'Acidic Pit', 'Static Field', 'Fire Cyclone',
        'Illusory Fireball', 'Thunder Step', 'Sleet Storm', "Melf's Minute Meteors", 'Erupting Earth', 'Tidal Wave',
        'Dahlian Greatbow', 'Stinking Cloud', 'Hunger of Hadar', 'Fear', 'Fly', 'Daylight', 'Counterspell'
      ],
      [
        'Ice Storm', 'Gravity Sinkhole', 'Spatial Compression', 'Toxic Miasma', 'Geyser', 'Orbital Stones', 'Devour Shadow',
        "Raulothim's Psychic Lance", 'Blight', 'Vitriolic Sphere', 'Wall of Fire', 'Storm Sphere', 'Sickening Radiance',
        'Phantasmal Killer', 'Fire Shield', 'Greater Invisibility'
      ],
      [
        'Cone of Cold', 'Synaptic Static', 'Cloudkill', 'Acid Rain', "Jallarzi's Storm of Radiance", 'Immolation',
        'Insect Plague', 'Telekinesis', "Bigby's Hand"
      ],
      ['Chain Lightning', 'Disintegrate', 'Sunbeam', 'Circle of Death', "Otiluke's Freezing Sphere", 'Wall of Ice', 'Eyebite'],
      ['Delayed Blast Fireball', 'Rain of Fire', "Caius' Swift Sword", 'Prismatic Spray', 'Reverse Gravity'],
      ['Sunburst', 'Incendiary Cloud', 'Illusory Dragon', 'Earthquake', 'Befuddlement', 'Dominate Monster', 'Power Word Stun'],
      ['Meteor Swarm', 'Prismatic Wall', 'Weird', 'Shapechange']
    ],
    divine: [
      ['Guidance', 'Light', 'Thaumaturgy', 'Sacred Flame', 'Hobble', 'Toll the Dead', 'Word of Radiance', 'Resistance'],
      ['Guiding Bolt', 'Bane', 'Command', 'Deceiving Bolt', 'Shield of Faith', 'Sanctuary', 'Cause Fear'],
      ['Spiritual Weapon', 'Hold Person', 'Silence', 'Blindness/Deafness', 'Brilliance', 'Shatter', 'Calm Emotions'],
      ['Spirit Guardians', 'Dispel Magic', 'Daylight', 'Dahlian Greatbow', 'Beacon of Hope', 'Protection from Energy'],
      ['Guardian of Faith', 'Consult the Storm', 'Freedom of Movement', 'Death Ward', 'Aura of Purity'],
      ['Holy Flame', 'Destructive Wave', 'Insect Plague', 'Circle of Power', 'Mass Cure Wounds'],
      ['Sunbeam', 'Blade Barrier', 'Harm', 'Heal', 'True Seeing'],
      ['Rain of Fire', 'Divine Word', 'Conjure Celestial', 'Power Word Fortify', 'Etherealness'],
      ['Sunburst', 'Earthquake', 'Holy Aura', 'Mind Blank'],
      ['Tempest', 'Prismatic Wall', 'Mass Heal']
    ],
    primal: [
      [
        'Produce Flame', 'Starry Wisp', 'Druidcraft', 'Rock Slam', 'Water Bullet', 'Frostbite', 'Magic Stone', 'Poison Spray',
        'Control Flames', 'Shape Water', 'Hobble', 'Thorn Whip', 'Elementalism', 'Thunderclap', 'Guidance'
      ],
      [
        'Frost Shuriken', 'Crashing Wave', 'Melting Glob', 'Seeping Venom', 'Thunderwave', 'Faerie Fire', 'Entangle',
        'Lesser Earthquake', 'Fog Cloud', "Hunter's Mark"
      ],
      [
        'Moonbeam', 'Flaming Sphere', 'Heat Metal', 'Poison Dart', 'Wither and Bloom', 'Spike Growth', 'Crackle',
        'Dust Cyclone', "Caius' Earthen Embrace", 'Flame Blade', 'Gust of Wind', 'Brilliance', 'Shatter'
      ],
      [
        'Call Lightning', 'Sleet Storm', 'Water Cannon', 'Acidic Pit', 'Fire Cyclone', 'Static Field', 'Conjure Animals',
        'Dispel Magic', "Dryad's Kiss", 'Tidal Wave', 'Erupting Earth', 'Dahlian Greatbow', 'Daylight', 'Stinking Cloud'
      ],
      [
        'Ice Storm', 'Toxic Miasma', 'Geyser', 'Orbital Stones', 'Wall of Fire', 'Blight', 'Fire Shield', 'Consult the Storm',
        'Bewilder', 'Fount of Moonlight', 'Storm Sphere'
      ],
      ['Cone of Cold', 'Insect Plague', 'Acid Rain', 'Wall of Stone', 'Maelstrom', 'Conjure Elemental', 'Cloudkill'],
      ['Sunbeam', 'Wall of Thorns', 'Conjure Fey', 'Heal', 'Stalagmite', 'Chain Lightning', 'Petrify', 'Wall of Ice'],
      ['Rain of Fire', 'Reverse Gravity', 'Prismatic Spray', 'Etherealness'],
      ['Sunburst', 'Earthquake', 'Incendiary Cloud', 'Befuddlement', 'Great Wave'],
      ['Tempest', 'Shapechange', 'Prismatic Wall', 'Weird']
    ]
  },
  control: {
    arcane: [
      [
        'Light', 'Mage Hand', 'Minor Illusion', 'Prestidigitation', 'Deja Vu', 'Concussive Chord', 'Gust', 'Mold Earth',
        'Frostbite', 'Infestation', 'Scintillating Spray', 'Shape Water', 'Dancing Lights', 'Friends', 'Message',
        'Mind Sliver', 'Ray of Frost', 'Elementalism'
      ],
      [
        'Sleep', 'Grease', 'Shield', "Tasha's Hideous Laughter", 'Temporal Stutter', 'Create Pit', 'Illusory Pit',
        'Shadow Bind', 'Flash Freeze', 'Seeping Venom', 'Mind Ray', 'Crashing Wave', 'Awaken Rope', 'Magnify Gravity',
        'Gravity Pulse', "Tasha's Caustic Brew", 'Cause Fear', 'Crippling Agony', 'Feedback', 'Prismatic Flash', 'Empathy',
        'Lesser Earthquake', 'Entangle', 'Charm Person', 'Fog Cloud', 'Silent Image', 'Command'
      ],
      [
        'Web', 'Hold Person', "Rime's Binding Ice", 'Searing Shackles', 'Phantasmal Predator', 'Dancing Wave', 'Clay Touch',
        'Wall of Water', 'Reposition', 'Suggestion', "Tasha's Mind Whip", 'Stoke Fury', "Caius' Earthen Embrace", 'Fling',
        'Lesser Image', 'Dust Cyclone', 'Pyrotechnics', 'Backfire', 'Spike Growth', 'Blindness/Deafness', 'Phantasmal Force',
        'Darkness', 'Gust of Wind', 'Ray of Enfeeblement'
      ],
      [
        'Slow', 'Hypnotic Pattern', 'Counterspell', 'Acidic Pit', 'Static Field', 'Fire Cyclone', 'Instant Bulwark',
        'Blade Vortex', 'Pulse Wave', 'Wall of Sand', 'Illusory Fireball', 'Fear', 'Tidal Wave', 'Erupting Earth',
        'Sleet Storm', 'Stinking Cloud', 'Hunger of Hadar', 'Bestow Curse', 'Major Image', 'Dispel Magic'
      ],
      [
        'Bewilder', "Evard's Black Tentacles", 'Time Loop', 'Stone Coffin', 'Spatial Compression', 'Geyser', 'Devour Shadow',
        'Iron Garden', 'Gravity Sinkhole', "Raulothim's Psychic Lance", 'Charm Monster', 'Storm Sphere', 'Sickening Radiance',
        'Phantasmal Killer', 'Wall of Fire', 'Polymorph', "Otiluke's Resilient Sphere"
      ],
      [
        'Telekinesis', 'Wall of Force', 'Divide Self', 'Hold Monster', 'Dominate Person', 'Insect Plague', 'Synaptic Static',
        'Cloudkill', 'Acid Rain', 'Wall of Stone'
      ],
      [
        'Mass Suggestion', 'Petrify', 'Eyebite', "Otto's Irresistible Dance", 'Wall of Ice', 'Circle of Death',
        'Globe of Invulnerability'
      ],
      ['Reverse Gravity', 'Prismatic Spray', 'Project Image', 'Etherealness', 'Delayed Blast Fireball'],
      ['Dominate Monster', 'Inner World', 'Befuddlement', 'Incendiary Cloud', 'Earthquake', 'Power Word Stun'],
      ['Prismatic Wall', 'Weird', 'Shapechange', 'Meteor Swarm']
    ],
    divine: [
      ['Guidance', 'Light', 'Thaumaturgy', 'Resistance', 'Hobble', 'Toll the Dead', 'Message'],
      ['Command', 'Bane', 'Sanctuary', 'Cause Fear', 'Deceiving Bolt', 'Shield of Faith', 'Bless'],
      ['Hold Person', 'Silence', 'Blindness/Deafness', 'Calm Emotions', 'Suggestion', 'Spiritual Weapon'],
      ['Dispel Magic', 'Spirit Guardians', 'Bestow Curse', 'Fear', 'Slow', 'Stone Pact'],
      ['Guardian of Faith', 'Commandment', 'Consult the Storm', 'Bewilder', 'Aura of Purity', 'Freedom of Movement'],
      ['Hold Monster', 'Insect Plague', 'Dispel Evil and Good', 'Destructive Wave', 'Holy Flame', 'Dominate Person'],
      ['Blade Barrier', 'Sunbeam', 'Mass Suggestion', 'Harm', 'Globe of Invulnerability'],
      ['Divine Word', 'Rain of Fire', 'Power Word Fortify', 'Etherealness'],
      ['Earthquake', 'Holy Aura', 'Sunburst', 'Dominate Monster', 'Power Word Stun'],
      ['Prismatic Wall', 'Weird', 'Tempest', 'Mass Heal']
    ],
    primal: [
      [
        'Druidcraft', 'Thorn Whip', 'Message', 'Elementalism', 'Frostbite', 'Infestation', 'Hobble', 'Gust', 'Mold Earth',
        'Shape Water', 'Minor Illusion', 'Guidance'
      ],
      [
        'Entangle', 'Grasping Roots', 'Create Pit', 'Crashing Wave', 'Flash Freeze', 'Seeping Venom', 'Awaken Rope',
        'Faerie Fire', 'Fog Cloud', 'Charm Person', 'Lesser Earthquake', 'Ensnaring Strike', 'Thunderwave', 'Sleep'
      ],
      [
        'Spike Growth', 'Hold Person', 'Dancing Wave', 'Sprout Tree', 'Clay Touch', 'Wall of Water', 'Gust of Wind',
        'Heat Metal', "Caius' Earthen Embrace", 'Dust Cyclone', 'Warding Wind', 'Silence', 'Moonbeam', 'Web'
      ],
      [
        'Sleet Storm', 'Acidic Pit', 'Fire Cyclone', 'Static Field', 'Instant Bulwark', 'Wall of Sand', 'Conjure Animals',
        'Dispel Magic', "Dryad's Kiss", 'Tidal Wave', 'Slow', 'Stinking Cloud'
      ],
      [
        'Bewilder', 'Stone Coffin', 'Geyser', 'Grasping Vine', 'Dominate Beast', 'Wall of Fire', 'Expose Weakness',
        'Polymorph', 'Giant Insect', 'Charm Monster', 'Consult the Storm'
      ],
      ['Insect Plague', 'Acid Rain', 'Wall of Stone', 'Antilife Shell', 'Maelstrom', 'Hold Monster'],
      ['Wall of Thorns', 'Petrify', 'Conjure Fey', 'Sunbeam', 'Stalagmite', 'Wall of Ice', "Otto's Irresistible Dance"],
      ['Reverse Gravity', 'Rain of Fire', 'Prismatic Spray', 'Etherealness'],
      ['Earthquake', 'Befuddlement', 'Sunburst', 'Incendiary Cloud', 'Great Wave'],
      ['Tempest', 'Shapechange', 'Weird', 'Prismatic Wall']
    ]
  },
  support: {
    arcane: [
      [
        'Light', 'Mage Hand', 'Minor Illusion', 'Prestidigitation', 'Force Dart', 'Message', 'Dancing Lights', 'Friends',
        'Blade Ward'
      ],
      [
        'Shield', 'Protection from Evil and Good', 'Fog Cloud', 'Feather Fall', 'Awaken Rope', 'Feedback', 'Absorb Elements',
        'Turn Aside', 'Empathy', 'False Life', 'Expeditious Retreat', 'Armor of Agathys', 'Charm Person', 'Heroism', 'Grease'
      ],
      [
        'Invisibility', 'Enlarge/Reduce', 'Reposition', 'Mirror Image', 'Crystalline Shield', 'Force Spray', 'Time Skip',
        'Celerity', 'Backfire', 'Warding Wind', 'Blur', 'Enhance Ability', 'Magic Weapon', 'Darkness', 'Suggestion',
        'Gust of Wind', 'Arcane Vigor'
      ],
      [
        'Counterspell', 'Haste', 'Dispel Magic', 'Instant Bulwark', 'Fly', 'Intellect Fortress', 'Protection from Energy',
        'Slow', 'Major Image', 'Fear'
      ],
      [
        'Greater Invisibility', 'Mirror Army', 'Stoneskin', 'Fire Shield', 'Expose Weakness', 'Dimension Door', 'Polymorph',
        "Otiluke's Resilient Sphere", 'Charm Monster'
      ],
      ['Wall of Force', 'Divide Self', "Bigby's Hand", 'Telekinesis', 'Wall of Stone', 'Hold Monster', 'Dominate Person'],
      ['Globe of Invulnerability', 'Split Timeline', 'True Seeing', 'Mass Suggestion', 'Wall of Ice', 'Arcane Gate'],
      ['Reverse Gravity', 'Prismatic Spray', "Caius' Swift Sword", 'Project Image', 'Power Word Fortify', 'Etherealness'],
      ['Mind Blank', 'Dominate Monster', 'Sunburst', 'Earthquake', 'Power Word Stun'],
      ['Prismatic Wall', 'Shapechange', 'Weird']
    ],
    divine: [
      ['Guidance', 'Light', 'Thaumaturgy', 'Resistance', 'Orison of Protection', 'Hobble', 'Sacred Flame', 'Toll the Dead'],
      [
        'Bless', 'Healing Word', 'Sanctuary', 'Cure Wounds', 'Reversal of Fortune', 'Shielding Hands', 'Shield of Faith',
        'Heroism', 'Protection from Evil and Good', 'Bane'
      ],
      [
        'Aid', 'Lesser Restoration', 'Silence', 'Warding Bond', 'Brilliance', 'Reposition', 'Enhance Ability', 'Magic Weapon',
        'Calm Emotions', 'Spiritual Weapon'
      ],
      [
        'Mass Healing Word', 'Beacon of Hope', 'Dispel Magic', 'Aura of Vitality', 'Aegis', 'Stone Pact', 'Haste',
        'Protection from Energy', 'Remove Curse', 'Spirit Guardians', "Crusader's Mantle"
      ],
      ['Death Ward', 'Freedom of Movement', 'Commandment', 'Aura of Life', 'Aura of Purity', 'Guardian of Faith'],
      ['Mass Cure Wounds', 'Greater Restoration', 'Holy Flame', 'Circle of Power', 'Dispel Evil and Good', 'Summon Celestial'],
      ['Heal', 'Blade Barrier', 'Sunbeam', 'True Seeing', 'Globe of Invulnerability'],
      ['Divine Word', 'Power Word Fortify', 'Conjure Celestial', 'Rain of Fire', 'Etherealness'],
      ['Holy Aura', 'Sunburst', 'Earthquake', 'Mind Blank'],
      ['Mass Heal', 'Power Word Heal', 'Shapechange', 'Prismatic Wall']
    ],
    primal: [
      ['Druidcraft', 'Guidance', 'Resistance', 'Hobble', 'Message', 'Elementalism', 'Starry Wisp', 'Thorn Whip'],
      [
        'Healing Word', 'Cure Wounds', 'Longstrider', 'Faerie Fire', 'Absorb Elements', 'Protection from Evil and Good',
        'Entangle', 'Fog Cloud'
      ],
      [
        'Barkskin', 'Aid', 'Lesser Restoration', 'Crystalline Shield', 'Sprout Tree', 'Wither and Bloom', 'Enhance Ability',
        'Healing Spirit', 'Pass without Trace', 'Warding Wind', 'Magic Weapon', 'Silence', 'Brilliance', 'Enlarge/Reduce'
      ],
      [
        'Aura of Vitality', 'Protection from Energy', 'Instant Bulwark', 'Conjure Animals', 'Dispel Magic', 'Stone Pact',
        "Dryad's Kiss", 'Call Lightning'
      ],
      [
        'Stoneskin', 'Freedom of Movement', 'Fount of Moonlight', 'Polymorph', 'Expose Weakness', 'Conjure Woodland Beings',
        'Death Ward'
      ],
      ['Mass Cure Wounds', 'Greater Restoration', 'Antilife Shell', 'Wall of Stone', 'Insect Plague', 'Maelstrom'],
      ['Heal', 'Wall of Thorns', 'Sunbeam', 'Conjure Fey', 'Stalagmite', 'True Seeing'],
      ['Reverse Gravity', 'Rain of Fire', 'Etherealness', 'Prismatic Spray'],
      ['Animal Shapes', 'Earthquake', 'Sunburst', 'Befuddlement', 'Mind Blank'],
      ['Shapechange', 'Mass Heal', 'Tempest', 'Power Word Heal']
    ]
  },
  summon: {
    arcane: [
      [
        'Light', 'Mage Hand', 'Minor Illusion', 'Prestidigitation', 'Memento Mori', 'Force Dart', 'Dancing Lights', 'Message',
        'Friends', 'Chill Touch'
      ],
      [
        'Shield', 'Fog Cloud', 'Grease', 'Eldritch Rift', 'Minor Drain', 'Expeditious Retreat', 'False Life',
        'Frost Shuriken', 'Witch Bolt'
      ],
      [
        'Flaming Sphere', 'Reposition', 'Web', 'Cloud of Daggers', "Caius' Earthen Embrace", 'Spirit Echo', 'Dust Cyclone',
        'Phantasmal Force', 'Darkness', 'Invisibility', 'Mirror Image'
      ],
      [
        'Summon Undead', 'Summon Fey', 'Hunger of Hadar', "Melf's Minute Meteors", 'Reflection of Dancing Blades',
        'Conjure Animals', 'Major Image', 'Dispel Magic', 'Fly', 'Sleet Storm', 'Vampiric Touch', 'Counterspell'
      ],
      [
        'Summon Construct', 'Summon Aberration', 'Summon Elemental', 'Conjure Minor Elementals', 'Storm Sphere',
        "Mordenkainen's Faithful Hound", "Evard's Black Tentacles", 'Dimension Door'
      ],
      ['Summon Dragon', 'Conjure Elemental', 'Animate Objects', "Bigby's Hand", 'Telekinesis', 'Wall of Force', 'Cloudkill'],
      [
        'Summon Fiend', 'Globe of Invulnerability', 'Chain Lightning', 'Arcane Gate', 'Conjure Fey', 'Circle of Death',
        'Wall of Ice'
      ],
      ["Caius' Swift Sword", 'Reverse Gravity', 'Project Image', 'Prismatic Spray', 'Etherealness'],
      ['Illusory Dragon', 'Incendiary Cloud', 'Dominate Monster', 'Sunburst', 'Earthquake', 'Power Word Stun'],
      ['Prismatic Wall', 'Meteor Swarm', 'Shapechange', 'Weird']
    ],
    divine: [
      ['Guidance', 'Light', 'Thaumaturgy', 'Resistance', 'Hobble', 'Orison of Protection', 'Toll the Dead', 'Sacred Flame'],
      ['Sanctuary', 'Command', 'Bless', 'Healing Word', 'Deceiving Bolt', 'Bane', 'Guiding Bolt', 'Shield of Faith'],
      ['Spiritual Weapon', 'Silence', 'Hold Person', 'Aid', 'Brilliance', 'Blindness/Deafness', 'Warding Bond'],
      ['Spirit Guardians', 'Dispel Magic', 'Mass Healing Word', 'Aura of Vitality', "Crusader's Mantle", 'Beacon of Hope'],
      ['Guardian of Faith', 'Death Ward', 'Consult the Storm', 'Aura of Life', 'Aura of Purity'],
      ['Summon Celestial', 'Insect Plague', 'Holy Flame', 'Dispel Evil and Good', 'Circle of Power'],
      ['Blade Barrier', 'Heal', 'Sunbeam', 'True Seeing', 'Globe of Invulnerability'],
      ['Conjure Celestial', 'Divine Word', 'Power Word Fortify', 'Rain of Fire', 'Etherealness'],
      ['Holy Aura', 'Earthquake', 'Sunburst', 'Mind Blank'],
      ['Shapechange', 'Mass Heal', 'Power Word Heal', 'Tempest']
    ],
    primal: [
      ['Druidcraft', 'Thorn Whip', 'Message', 'Elementalism', 'Hobble', 'Guidance', 'Mold Earth', 'Starry Wisp', 'Resistance'],
      ['Entangle', 'Fog Cloud', 'Faerie Fire', 'Lesser Earthquake', 'Ensnaring Strike', 'Thunderwave', 'Healing Word'],
      [
        'Summon Beast', 'Flaming Sphere', 'Spike Growth', 'Barkskin', 'Healing Spirit', 'Dust Cyclone', 'Moonbeam',
        'Spirit Echo', 'Silence'
      ],
      ['Conjure Animals', 'Summon Fey', 'Call Lightning', 'Sleet Storm', "Dryad's Kiss", 'Dispel Magic'],
      [
        'Conjure Woodland Beings', 'Summon Elemental', 'Giant Insect', 'Conjure Minor Elementals', 'Consult the Storm',
        'Grasping Vine', 'Dominate Beast'
      ],
      ['Conjure Elemental', 'Insect Plague', 'Antilife Shell', 'Wall of Stone', 'Maelstrom'],
      ['Conjure Fey', 'Wall of Thorns', 'Sunbeam', 'Heal', 'Stalagmite', 'Petrify'],
      ['Reverse Gravity', 'Rain of Fire', 'Etherealness', 'Prismatic Spray'],
      ['Animal Shapes', 'Earthquake', 'Sunburst', 'Incendiary Cloud', 'Great Wave', 'Befuddlement'],
      ['Shapechange', 'Tempest', 'Weird', 'Prismatic Wall']
    ]
  }
};

// the highest CR that tops out at each spell level, from level 1
const SPELL_LEVEL_CRS = [0.5, 2, 4, 7, 10, 12, 14, 16];

export function highestSpellLevel(cr: string, fullCaster = true): number {
  const index = SPELL_LEVEL_CRS.findIndex(limit => getSortCr(cr) <= limit);
  const level = index < 0 ? 9 : index + 1;
  return fullCaster ? level : Math.ceil(level / 2);
}

// what decides a monster's spells
export interface SpellPlan {
  use: SpellUse;
  list: CasterList;
  cr: string;
  fullCaster: boolean;
  theme?: string;
  spells?: DraftSpells;
}

export interface SpellPick {
  name: string;
  level: number; // -1 for hand-added spells
  label?: SpellBucket;
  note?: string;
  canSwap?: boolean;
}

export interface SpellRow {
  label: string;
  spells: SpellPick[];
}

// healers keep a healing spell and summoners something to summon, whatever the theme or shuffle
const MAINSTAYS: Partial<Record<SpellUse, RegExp>> = {
  support: /Heal|Cure Wounds|^Aid$|Aura of (Life|Vitality)/,
  summon: /^(Summon|Conjure|Giant Insect|Gate)/
};
// spells that are nearly the same, so a list doesn't show both
const TWINS: readonly (readonly [string, string])[] = [
  ['Memento Mori', 'Chill Touch'],
  ['Scintillating Bolt', 'Prismatic Bolt']
];
const FEWEST_SHOWN = 2; // the highest level only shows this many
// how likely shuffled spells are to be picked, next to the first one in an unthemed list
const LAST_WEIGHT = 0.35; // the first spells are the most iconic, so the odds fall toward the end of a list
const THEMED_WEIGHT = 3;
const OTHER_THEME_WEIGHT = 0.4; // a fire mage can still have Ice Knife, but not often
const ENOUGH_THEMED = 3; // with fewer than this at a level, always having one would mean always having the same one

// a uniform [0, 1) number that looks random, but is the same each time for the same seed and name
function scramble(seed: number, name: string): number {
  let hash = seed | 0;
  for (const letter of name) {
    hash = Math.imul(hash ^ letter.charCodeAt(0), 0x01000193);
    hash ^= hash >>> 15;
  }
  return (hash >>> 0) / 2 ** 32;
}

// divine and primal casters can take a theme from each other, so a storm cleric gets Call Lightning
const NEIGHBORS: Partial<Record<CasterList, CasterList>> = { divine: 'primal', primal: 'divine' };

// themed spells from other styles, except for the fighting styles, which only cast what suits a melee
function themedElsewhere({ use, list }: SpellPlan, level: number, themed: ReadonlySet<string>): string[] {
  if (use === 'close' || use === 'mobile') {
    return [];
  }
  const neighbor = NEIGHBORS[list];
  const lists = neighbor ? [list, neighbor] : [list];
  const pools = lists.flatMap(from => (['ranged', 'control', 'support', 'summon'] as const).flatMap(other => SPELLS[other][from][level]));
  return pools.filter(name => themed.has(name));
}

// whichever twin comes second goes to the back of the line
function partTwins(names: string[]): string[] {
  const second = new Set(
    TWINS.filter(pair => pair.every(name => names.includes(name))).map(([a, b]) => (names.indexOf(a) < names.indexOf(b) ? b : a))
  );
  return [...names.filter(name => !second.has(name)), ...names.filter(name => second.has(name))];
}

const OTHER_THEMES: ReadonlySet<string> = new Set(SPELL_THEMES.flatMap(theme => theme.spells));

// a random order where heavier spells tend to come first
function shuffledOrder(pool: string[], themed: ReadonlySet<string>, seed: number): string[] {
  const weightOf = (name: string, place: number): number => {
    if (themed.has(name)) {
      return THEMED_WEIGHT;
    }
    const weight = 1 - (1 - LAST_WEIGHT) * place;
    return themed.size && OTHER_THEMES.has(name) ? weight * OTHER_THEME_WEIGHT : weight;
  };
  return pool
    .map((name, i) => ({ name, key: -Math.log(1 - scramble(seed, name)) / weightOf(name, i / pool.length) }))
    .sort((a, b) => a.key - b.key)
    .map(({ name }) => name);
}

const withFirst = (names: string[], isFirst: (name: string) => boolean): string[] => {
  const found = names.findIndex(isFirst);
  return found < 0 ? names : [names[found], ...names.filter((_, i) => i !== found)];
};

// every spell that could be picked at a level, in the order they'd be used
function spellOrder(plan: SpellPlan, level: number): string[] {
  const { use, list, spells, theme } = plan;
  const typed = spells?.levels?.[level]?.order;
  if (typed) {
    return typed;
  }
  const pool = SPELLS[use][list][level];
  const themeDef = spellThemeById(theme);
  const exclusive = use === 'close' || use === 'mobile' ? [] : (themeDef?.onlyThemed?.[level] ?? []);
  const themed = new Set([...(themeDef?.spells ?? []), ...exclusive]);
  const all = [
    ...new Set([...pool.filter(name => themed.has(name)), ...exclusive, ...themedElsewhere(plan, level, themed), ...pool])
  ];
  const seed = spells?.seed;
  let order = partTwins(seed === undefined ? all : shuffledOrder(all, themed, seed));
  if (seed !== undefined && all.filter(name => themed.has(name)).length >= ENOUGH_THEMED) {
    order = withFirst(order, name => themed.has(name));
  }
  const mainstay = MAINSTAYS[use];
  const hasMainstay = !mainstay || order.slice(0, FEWEST_SHOWN).some(name => mainstay.test(name));
  return hasMainstay ? order : withFirst(order, name => mainstay.test(name));
}

const removedAt = (spells: DraftSpells | undefined, level: number): number => spells?.levels?.[level]?.removed ?? 0;

// styles that mostly fight get weaker spells and fewer of them
export function spellRows(plan: SpellPlan): SpellRow[] {
  const { cr, fullCaster, spells } = plan;
  const top = highestSpellLevel(cr, fullCaster);
  const pick = (level: number, count: number): SpellPick[] => {
    const order = spellOrder(plan, level);
    const shown = Math.max(0, count - removedAt(spells, level));
    const canSwap = order.length > shown;
    return order.slice(0, shown).map(name => ({ name, level, canSwap }));
  };
  const lower = (count: number) => (top > 1 ? pick(top - 1, count) : []);
  const generated = new Map<SpellBucket, SpellPick[]>(
    spells?.onlyAdded
      ? []
      : fullCaster
        ? [
            ['At will', pick(0, 3)],
            ['2/day each', lower(3)],
            ['1/day each', pick(top, 2)]
          ]
        : [
            ['At will', pick(0, 2)],
            ['1/day each', [...lower(1), ...pick(top, 2)]]
          ]
  );
  const seen = new Set([...generated.values()].flat().map(spell => spell.name.toLowerCase()));
  const extra = new Map<SpellBucket, SpellPick[]>();
  for (const added of spells?.added ?? []) {
    const key = added.name.toLowerCase();
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    const list = extra.get(added.label) ?? [];
    list.push({ name: added.name, level: -1, label: added.label, note: added.note, canSwap: false });
    extra.set(added.label, list);
  }
  return SPELL_BUCKETS.map(label => ({
    label,
    spells: [...(generated.get(label) ?? []), ...(extra.get(label) ?? [])]
  })).filter(row => row.spells.length);
}

const shownAt = (plan: SpellPlan, level: number): number =>
  spellRows(plan).flatMap(row => row.spells).filter(spell => spell.level === level).length;

export const hasSpareSpell = (plan: SpellPlan, level: number): boolean => level >= 0 && spellOrder(plan, level).length > shownAt(plan, level);

// a few more spells that suit the monster, strongest first
export function suggestedSpells(plan: SpellPlan, count: number): string[] {
  const has = new Set(spellRows(plan).flatMap(row => row.spells.map(spell => spell.name.toLowerCase())));
  const levels = Array.from({ length: highestSpellLevel(plan.cr, plan.fullCaster) + 1 }, (_, level) => level).reverse();
  const each = Math.max(2, Math.ceil(count / levels.length));
  return levels.flatMap(level => spellOrder(plan, level).filter(name => !has.has(name.toLowerCase())).slice(0, each)).slice(0, count);
}

const withLevel = (plan: SpellPlan, level: number, order: string[], removed: number): DraftSpells => ({
  ...plan.spells,
  levels: { ...plan.spells?.levels, [level]: { order, removed } }
});

// puts the next unused spell of the same level in its place, and the old one at the back of the line
export function swapSpell(plan: SpellPlan, { name, level }: SpellPick): DraftSpells {
  if (level < 0) {
    return plan.spells ?? {};
  }
  const order = spellOrder(plan, level);
  const next = order[shownAt(plan, level)];
  if (!next) {
    return plan.spells ?? {};
  }
  const swapped = order.filter(other => other !== next).map(other => (other === name ? next : other));
  return withLevel(plan, level, [...swapped, name], removedAt(plan.spells, level));
}

export function addSpell(spells: DraftSpells | undefined, name: string, label: SpellBucket): DraftSpells {
  const trimmed = name.trim();
  if (!trimmed) {
    return spells ?? {};
  }
  const without = (spells?.added ?? []).filter(entry => entry.name.toLowerCase() !== trimmed.toLowerCase());
  return { ...spells, added: [...without, { name: trimmed, label }] };
}

export function removeSpell(plan: SpellPlan, { name, level }: SpellPick): DraftSpells {
  if (level < 0) {
    const added = (plan.spells?.added ?? []).filter(entry => entry.name.toLowerCase() !== name.toLowerCase());
    return { ...plan.spells, added: added.length ? added : undefined };
  }
  const order = spellOrder(plan, level).filter(other => other !== name);
  return withLevel(plan, level, [...order, name], removedAt(plan.spells, level) + 1);
}

// new spells, but no more of them than before; hand-added spells stay put
export function shuffleSpells(spells: DraftSpells | undefined, seed = Math.floor(Math.random() * 2 ** 31)): DraftSpells {
  const levels = Object.entries(spells?.levels ?? {}).filter(([, { removed }]) => removed);
  return {
    seed,
    levels: Object.fromEntries(levels.map(([level, { removed }]) => [level, { removed }])),
    ...(spells?.added?.length ? { added: spells.added } : {})
  };
}
