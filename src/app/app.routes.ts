import { Routes, UrlMatcher, UrlSegment } from '@angular/router';
import { NotFoundComponent } from './error/not-found/not-found.component';
import { ServerErrorComponent } from './error/server-error/server-error.component';
import { pageTitle } from './shared/list-page/list-detail';

const loadClasses = () =>
  import('./controllers/classes/classes.component').then(m => m.ClassesComponent);
const loadSpells = () =>
  import('./controllers/spells/spells.component').then(m => m.SpellsComponent);
const loadBestiary = () =>
  import('./controllers/bestiary/bestiary.component').then(m => m.BestiaryComponent);
const loadBackgrounds = () =>
  import('./controllers/backgrounds/backgrounds.component').then(m => m.BackgroundsComponent);
const loadAncestries = () =>
  import('./controllers/ancestries/ancestries.component').then(m => m.AncestriesComponent);
const loadFeats = () =>
  import('./controllers/feats/feats.component').then(m => m.FeatsComponent);
const loadItems = () =>
  import('./controllers/items/items.component').then(m => m.ItemsComponent);
const loadOtherFeatures = () =>
  import('./controllers/other-features/other-features.component').then(m => m.OtherFeaturesComponent);
const loadConditions = () =>
  import('./controllers/conditions/conditions.component').then(m => m.ConditionsComponent);
const loadRules = () =>
  import('./controllers/rules/rules.component').then(m => m.RulesComponent);
const loadCharacterBuilder = () =>
  import('./controllers/character-builder/character-builder.component').then(m => m.CharacterBuilderComponent);
const loadEncounterBuilder = () =>
  import('./controllers/encounter-builder/encounter-builder.component').then(m => m.EncounterBuilderComponent);
const loadHexmap = () =>
  import('./controllers/hexmap/hexmap.component').then(m => m.HexmapComponent);

// /map and /map/:place share one route so moving between places reuses the map rather than rebuilding it
const mapMatcher: UrlMatcher = segments => {
  if (segments[0]?.path !== 'map' || segments.length > 2) {
    return null;
  }
  const posParams: Record<string, UrlSegment> = segments[1] ? { place: segments[1] } : {};
  return { consumed: segments, posParams };
};

export const routes: Routes = [
  { path: '', redirectTo: 'classes', pathMatch: 'full' },
  { path: 'classes', title: pageTitle('Classes'), loadComponent: loadClasses },
  { path: 'classes/:className', loadComponent: loadClasses },
  { path: 'spells', title: pageTitle('Spells'), loadComponent: loadSpells },
  { path: 'spells/:spellName', loadComponent: loadSpells },
  { path: 'bestiary', title: pageTitle('Bestiary'), loadComponent: loadBestiary },
  { path: 'bestiary/:monsterName', loadComponent: loadBestiary },
  { path: 'backgrounds', title: pageTitle('Backgrounds'), loadComponent: loadBackgrounds },
  { path: 'backgrounds/:backgroundName', loadComponent: loadBackgrounds },
  { path: 'ancestries', title: pageTitle('Ancestries'), loadComponent: loadAncestries },
  { path: 'ancestries/:ancestryName', loadComponent: loadAncestries },
  { path: 'feats', title: pageTitle('Feats'), loadComponent: loadFeats, data: { mode: 'feats' } },
  { path: 'feats/:featName', loadComponent: loadFeats, data: { mode: 'feats' } },
  { path: 'epic-boons', title: pageTitle('Epic Boons'), loadComponent: loadFeats, data: { mode: 'epic-boons' } },
  { path: 'epic-boons/:featName', loadComponent: loadFeats, data: { mode: 'epic-boons' } },
  { path: 'items', title: pageTitle('Items'), loadComponent: loadItems },
  { path: 'items/:itemName', loadComponent: loadItems },
  { path: 'other-features', title: pageTitle('Misc. Features'), loadComponent: loadOtherFeatures },
  { path: 'other-features/:feature', loadComponent: loadOtherFeatures },
  { path: 'conditions', title: pageTitle('Conditions'), loadComponent: loadConditions },
  { path: 'conditions/:conditionName', loadComponent: loadConditions },
  { path: 'rules', title: pageTitle('Rules'), loadComponent: loadRules },
  { path: 'rules/:ruleName', loadComponent: loadRules },
  { path: 'character-builder', title: pageTitle('Character Builder'), loadComponent: loadCharacterBuilder },
  { path: 'encounter-builder', title: pageTitle('Encounter Builder'), loadComponent: loadEncounterBuilder },
  // fullBleed: the page fills the window below the navbar, so the shell drops Occultum and the theme's side decorations
  // the map sets its own title from the place in view
  { matcher: mapMatcher, loadComponent: loadHexmap, data: { fullBleed: true } },
  { path: '404', title: pageTitle('Not Found'), component: NotFoundComponent },
  { path: '500', title: pageTitle('Server Error'), component: ServerErrorComponent },
  { path: '**', title: pageTitle('Not Found'), component: NotFoundComponent }
];
