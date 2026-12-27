import { Routes, UrlMatcher, UrlSegment } from '@angular/router';
import { NotFoundComponent } from './error/not-found/not-found.component';
import { ServerErrorComponent } from './error/server-error/server-error.component';

const loadHome = () =>
  import('./pages/home/home.component').then(m => m.HomeComponent);
const loadClasses = () =>
  import('./pages/compendium/classes/classes.component').then(m => m.ClassesComponent);
const loadSpells = () =>
  import('./pages/compendium/spells/spells.component').then(m => m.SpellsComponent);
const loadBestiary = () =>
  import('./pages/compendium/bestiary/bestiary.component').then(m => m.BestiaryComponent);
const loadBackgrounds = () =>
  import('./pages/compendium/backgrounds/backgrounds.component').then(m => m.BackgroundsComponent);
const loadAncestries = () =>
  import('./pages/compendium/ancestries/ancestries.component').then(m => m.AncestriesComponent);
const loadFeats = () =>
  import('./pages/compendium/feats/feats.component').then(m => m.FeatsComponent);
const loadItems = () =>
  import('./pages/compendium/items/items.component').then(m => m.ItemsComponent);
const loadOtherFeatures = () =>
  import('./pages/compendium/other-features/other-features.component').then(m => m.OtherFeaturesComponent);
const loadConditions = () =>
  import('./pages/compendium/conditions/conditions.component').then(m => m.ConditionsComponent);
const loadRules = () =>
  import('./pages/compendium/rules/rules.component').then(m => m.RulesComponent);
const loadCharacterBuilder = () =>
  import('./pages/tools/character-builder/character-builder.component').then(m => m.CharacterBuilderComponent);
const loadEncounterBuilder = () =>
  import('./pages/tools/encounter-builder/encounter-builder.component').then(m => m.EncounterBuilderComponent);
const loadHoardBuilder = () =>
  import('./pages/tools/hoard-builder/hoard-builder.component').then(m => m.HoardBuilderComponent);
const loadMonsterCreator = () =>
  import('./pages/tools/monster-creator/monster-creator.component').then(m => m.MonsterCreatorComponent);
const loadNameGenerator = () =>
  import('./pages/tools/name-generator/name-generator.component').then(m => m.NameGeneratorComponent);
const loadHexmap = () =>
  import('./pages/hexmap/hexmap.component').then(m => m.HexmapComponent);
const loadLore = () =>
  import('./pages/lore/lore.component').then(m => m.LoreComponent);
const loadLoreReader = () =>
  import('./pages/lore/lore-reader/lore-reader.component').then(m => m.LoreReaderComponent);

// /map and /map/:place share one route so moving between places reuses the map rather than rebuilding it
const mapMatcher: UrlMatcher = segments => {
  if (segments[0]?.path !== 'map' || segments.length > 2) {
    return null;
  }
  const posParams: Record<string, UrlSegment> = segments[1] ? { place: segments[1] } : {};
  return { consumed: segments, posParams };
};

export const routes: Routes = [
  { path: '', title: 'Home', loadComponent: loadHome, pathMatch: 'full', data: { hideNavSearch: true } },
  { path: 'classes', title: 'Classes', loadComponent: loadClasses },
  { path: 'classes/:className', loadComponent: loadClasses },
  { path: 'spells', title: 'Spells', loadComponent: loadSpells },
  { path: 'spells/:spellName', loadComponent: loadSpells },
  { path: 'bestiary', title: 'Bestiary', loadComponent: loadBestiary },
  { path: 'bestiary/:monsterName', loadComponent: loadBestiary },
  { path: 'backgrounds', title: 'Backgrounds', loadComponent: loadBackgrounds },
  { path: 'backgrounds/:backgroundName', loadComponent: loadBackgrounds },
  { path: 'ancestries', title: 'Ancestries', loadComponent: loadAncestries },
  { path: 'ancestries/:ancestryName', loadComponent: loadAncestries },
  { path: 'feats', title: 'Feats', loadComponent: loadFeats, data: { mode: 'feats' } },
  { path: 'feats/:featName', loadComponent: loadFeats, data: { mode: 'feats' } },
  { path: 'epic-boons', title: 'Epic Boons', loadComponent: loadFeats, data: { mode: 'epic-boons' } },
  { path: 'epic-boons/:featName', loadComponent: loadFeats, data: { mode: 'epic-boons' } },
  { path: 'items', title: 'Items', loadComponent: loadItems },
  { path: 'items/:itemName', loadComponent: loadItems },
  { path: 'other-features', title: 'Misc. Features', loadComponent: loadOtherFeatures },
  { path: 'other-features/:feature', loadComponent: loadOtherFeatures },
  { path: 'conditions', title: 'Conditions', loadComponent: loadConditions },
  { path: 'conditions/:conditionName', loadComponent: loadConditions },
  { path: 'rules', title: 'Rules', loadComponent: loadRules },
  { path: 'rules/:ruleName', loadComponent: loadRules },
  { path: 'character-builder', title: 'Character Builder', loadComponent: loadCharacterBuilder },
  { path: 'encounter-builder', title: 'Encounter Builder', loadComponent: loadEncounterBuilder },
  { path: 'monster-creator', title: 'Monster Creator', loadComponent: loadMonsterCreator },
  { path: 'hoard-builder', title: 'Hoard Builder', loadComponent: loadHoardBuilder },
  { path: 'name-generator', title: 'Name Generator', loadComponent: loadNameGenerator },
  { path: 'lore', title: 'Lore', loadComponent: loadLore },
  { path: 'lore/:slug', loadComponent: loadLoreReader },
  // fullBleed: the page fills the window below the navbar, so the shell drops Occultum and the theme's side decorations
  // the map sets its own title from the place in view
  { matcher: mapMatcher, loadComponent: loadHexmap, data: { fullBleed: true } },
  { path: '404', title: 'Not Found', component: NotFoundComponent },
  // give the 404 cave a 'real' address
  { path: 'cave', title: 'An Unlighted Cave', component: NotFoundComponent },
  { path: '500', title: 'Server Error', component: ServerErrorComponent },
  { path: '**', title: 'Not Found', component: NotFoundComponent }
];
