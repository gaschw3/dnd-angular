import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { forkJoin } from 'rxjs';
import { faCheck, faCoins, faCopy, faDice, faMinus, faPlus, faRotateLeft, faShuffle, faXmark } from '@fortawesome/free-solid-svg-icons';

import {
  MoneyPart,
  MoneySegment,
  RARITY_LABELS,
  RARITY_SLUGS,
  TROVE_STYLES,
  TROVE_TIERS,
  TreasureItem,
  TreasureNames,
  TroveCoins,
  TroveStyle,
  TroveTier,
  VALUABLE_KINDS,
  VALUABLE_KIND_INFO,
  VALUABLE_RARITIES,
  ValuableKind,
  ValuableQuality,
  ValuableRarity,
  ValuationTables,
  appraisalsFor,
  describeValuable,
  formatAppraisalsLine,
  formatCoinWorking,
  formatFormula,
  formatMoney,
  formatTierLevels,
  formatTroveDice,
  formatValueWorking,
  moneyPart,
  moneyRangeSegments,
  pickTreasureName,
  readValuationTables,
  rerollValuableValue,
  rollCoins,
  rollTrove,
  rollValuable,
  troveTotal
} from 'src/app/models/treasure';
import { createCopyFeedback } from 'src/app/shared/helpers/clipboard';
import { capitalize } from 'src/app/shared/helpers/format.utils';
import { showServerError } from 'src/app/shared/helpers/navigation';
import { readJson, writeJson } from 'src/app/shared/helpers/storage';
import { IconComponent } from 'src/app/shared/icon/icon.component';
import { DndDataService } from 'src/app/shared/services/dnd-data.service';

const SETTINGS_STORAGE_KEY = 'eotcc_hoard_builder_v1';

interface StoredSettings {
  tierId?: string;
  styleId?: string;
  coinDice?: number;
  showDetails?: boolean;
}

interface TierOption {
  tier: TroveTier;
  label: string;
  title: string;
}

interface QualityOption {
  quality: ValuableQuality;
  label: string;
}

interface RarityOption {
  rarity: ValuableRarity;
  slug: string;
  label: string;
  letter: string;
}

interface CoinRow extends TroveCoins {
  id: number;
}

interface CoinRowView {
  row: CoinRow;
  totalDisplay: MoneyPart;
  working: string;
}

interface TreasureRow extends TreasureItem {
  id: number;
}

interface AppraisalDisplay {
  loose: MoneySegment[];
  average: MoneyPart;
  tight: MoneySegment[];
}

interface TreasureRowView {
  row: TreasureRow;
  raritySlug: string;
  rarityLabel: string;
  qualityLabel: string;
  nameLabel: string;
  valueDisplay: MoneyPart;
  formulaText: string;
  working: string;
  troveDiceText: string;
  workingTooltip: string;
  appraisals?: AppraisalDisplay;
}

interface KindGroupView {
  kind: ValuableKind;
  title: string;
  rows: TreasureRowView[];
  totalDisplay: MoneyPart;
}

// what the current list came from, for the heading over it
interface TroveSummary {
  tier: TroveTier;
  style: TroveStyle;
  itemDice: number[];
  troveCount: number;
  edited: boolean;
}

const RARITY_LETTERS: Record<ValuableRarity, string> = {
  common: 'C',
  uncommon: 'U',
  rare: 'R',
  veryRare: 'V',
  legendary: 'L'
};

@Component({
  imports: [IconComponent],
  selector: 'app-hoard-builder',
  templateUrl: './hoard-builder.component.html',
  styleUrls: ['./hoard-builder.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class HoardBuilderComponent implements OnInit {
  readonly faCoins = faCoins;
  readonly faDice = faDice;
  readonly faMinus = faMinus;
  readonly faPlus = faPlus;
  readonly faShuffle = faShuffle;
  readonly faRotateLeft = faRotateLeft;
  readonly faXmark = faXmark;
  readonly faCopy = faCopy;
  readonly faCheck = faCheck;

  readonly tierOptions: readonly TierOption[] = TROVE_TIERS.map(tier => {
    const levels = formatTierLevels(tier);
    return { tier, label: `Lvl ${levels} · ${tier.troveDice}d6`, title: `${tier.name}, levels ${levels}` };
  });
  readonly styles = TROVE_STYLES;
  readonly kinds = VALUABLE_KINDS;
  readonly kindInfo = VALUABLE_KIND_INFO;
  readonly rarityOptions: readonly RarityOption[] = VALUABLE_RARITIES.map(rarity => ({
    rarity,
    slug: RARITY_SLUGS[rarity],
    label: RARITY_LABELS[rarity],
    letter: RARITY_LETTERS[rarity]
  }));
  readonly qualityOptions: readonly QualityOption[] = (['inferior', 'normal', 'superior'] as const).map(quality => ({
    quality,
    label: capitalize(quality)
  }));

  readonly tier = signal<TroveTier>(TROVE_TIERS[1]);
  readonly style = signal<TroveStyle>(TROVE_STYLES[0]);
  readonly coinDice = signal(1);
  readonly itemDiceCount = computed(() => this.tier().troveDice - this.coinDice());
  readonly coinMultiplierText = computed(() => `${this.tier().coinMultiplier.toLocaleString('en-US')} ${this.tier().coinUnit}`);
  readonly singleQuality = signal<ValuableQuality>('normal');
  readonly showDetails = signal(false);

  private readonly tables = signal<ValuationTables | undefined>(undefined);
  private readonly names = signal<TreasureNames | undefined>(undefined);
  readonly ready = computed(() => !!this.tables() && !!this.names());

  readonly coinRows = signal<CoinRow[]>([]);
  readonly rows = signal<TreasureRow[]>([]);
  readonly summary = signal<TroveSummary | undefined>(undefined);
  private nextId = 1;

  readonly coinViews = computed<CoinRowView[]>(() =>
    this.coinRows().map(row => ({
      row,
      totalDisplay: moneyPart(row.total),
      working: formatCoinWorking(row)
    }))
  );

  // listed by kind, in the order they were rolled within each, with display fields precomputed
  readonly groups = computed<KindGroupView[]>(() => {
    const tables = this.tables();
    return VALUABLE_KINDS.map(kind => {
      const kindRows = this.rows().filter(row => row.kind === kind);
      const total = kindRows.reduce((sum, row) => sum + row.value, 0);
      const views: TreasureRowView[] = kindRows.map(row => {
        const formulaText = formatFormula(row.formula, row.unit);
        const working = formatValueWorking(row);
        const troveDiceText = formatTroveDice(row.troveDice);
        const appraisal = tables ? appraisalsFor(tables[row.kind][row.rarity], row.quality) : undefined;
        return {
          row,
          raritySlug: RARITY_SLUGS[row.rarity],
          rarityLabel: RARITY_LABELS[row.rarity],
          qualityLabel: row.quality === 'normal' ? '' : capitalize(row.quality),
          nameLabel: row.name ? capitalize(row.name) : VALUABLE_KIND_INFO[row.kind].singular,
          valueDisplay: moneyPart(row.value),
          formulaText,
          working,
          troveDiceText,
          workingTooltip: troveDiceText ? `${formulaText} → ${working} (${troveDiceText})` : `${formulaText} → ${working}`,
          appraisals: appraisal
            ? {
                loose: moneyRangeSegments(appraisal.loose),
                average: moneyPart(appraisal.average),
                tight: moneyRangeSegments(appraisal.tight)
              }
            : undefined
        };
      });
      return { kind, title: VALUABLE_KIND_INFO[kind].itemName, rows: views, totalDisplay: moneyPart(total) };
    }).filter(group => group.rows.length > 0);
  });

  readonly coinsTotal = computed(() => this.coinRows().reduce((sum, row) => sum + row.total, 0));
  readonly itemsTotal = computed(() => this.rows().reduce((sum, row) => sum + row.value, 0));
  readonly total = computed(() => troveTotal({ coins: this.coinRows(), items: this.rows() }));
  readonly totalDisplay = computed(() => moneyPart(this.total()));
  readonly coinsTotalDisplay = computed(() => moneyPart(this.coinsTotal()));
  readonly itemsTotalDisplay = computed(() => moneyPart(this.itemsTotal()));
  readonly hasResults = computed(() => this.coinRows().length > 0 || this.rows().length > 0);

  readonly summaryText = computed(() => {
    const summary = this.summary();
    if (!summary || !this.hasResults()) {
      return '';
    }
    if (summary.troveCount > 1) {
      return `${summary.troveCount} troves`;
    }
    const base = `${summary.tier.name} · ${summary.style.name}`;
    if (this.showDetails() && !summary.edited && summary.itemDice.length) {
      return `${base} · item dice ${summary.itemDice.join(' + ')}`;
    }
    return base;
  });

  private readonly clipboard = createCopyFeedback();
  readonly copied = this.clipboard.copied;

  private dataService = inject(DndDataService);
  private destroyRef = inject(DestroyRef);
  private router = inject(Router);

  ngOnInit(): void {
    this.loadSettings();
    forkJoin({ items: this.dataService.getItems(), names: this.dataService.getTreasureNames() })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ items, names }) => {
          try {
            this.tables.set(readValuationTables(items));
          } catch (err) {
            console.error(err);
            showServerError(this.router);
            return;
          }
          this.names.set(names);
        },
        error: () => showServerError(this.router)
      });
  }

  setTier(tier: TroveTier): void {
    this.tier.set(tier);
    this.coinDice.update(dice => Math.min(dice, tier.troveDice));
    this.saveSettings();
  }

  setStyle(style: TroveStyle): void {
    this.style.set(style);
    this.saveSettings();
  }

  stepCoinDice(delta: number): void {
    this.coinDice.update(dice => Math.min(Math.max(dice + delta, 0), this.tier().troveDice));
    this.saveSettings();
  }

  toggleDetails(): void {
    this.showDetails.update(show => !show);
    this.saveSettings();
  }

  rollHoard(): void {
    const tables = this.tables();
    const names = this.names();
    if (!tables || !names) {
      return;
    }
    const trove = rollTrove({ tier: this.tier(), style: this.style(), coinDice: this.coinDice() }, tables, names);
    this.coinRows.set(trove.coins ? [this.toCoinRow(trove.coins)] : []);
    this.rows.set(trove.items.map(item => this.toRow(item)));
    this.summary.set({ tier: trove.tier, style: trove.style, itemDice: trove.itemDice, troveCount: 1, edited: false });
  }

  addHoard(): void {
    const tables = this.tables();
    const names = this.names();
    if (!tables || !names) {
      return;
    }
    const trove = rollTrove(
      { tier: this.tier(), style: this.style(), coinDice: this.coinDice() },
      tables,
      names,
      Math.random,
      this.usedNames()
    );
    if (trove.coins) {
      this.coinRows.update(coins => [...coins, this.toCoinRow(trove.coins!)]);
    }
    this.rows.update(rows => [...rows, ...trove.items.map(item => this.toRow(item))]);
    const prev = this.summary();
    this.summary.set(
      prev
        ? { ...prev, troveCount: prev.troveCount + 1, itemDice: [], edited: true }
        : { tier: trove.tier, style: trove.style, itemDice: trove.itemDice, troveCount: 1, edited: false }
    );
  }

  rollSingle(kind: ValuableKind, rarity: ValuableRarity): void {
    const tables = this.tables();
    const names = this.names();
    if (!tables || !names) {
      return;
    }
    const item = rollValuable(kind, rarity, this.singleQuality(), tables, names, Math.random, this.usedNames());
    this.rows.update(rows => [...rows, this.toRow(item)]);
    this.markEdited();
  }

  // rerolls only the value dice, keeping the item's flavour name intact
  rerollValue(row: TreasureRow): void {
    const tables = this.tables();
    if (!tables) {
      return;
    }
    this.replaceRow(row, rerollValuableValue(row, tables));
  }

  rerollName(row: TreasureRow): void {
    const names = this.names();
    if (!names) {
      return;
    }
    const name = pickTreasureName(names, row.kind, row.rarity, Math.random, this.usedNames());
    this.replaceRow(row, { ...row, name });
  }

  removeRow(row: TreasureRow): void {
    this.rows.update(rows => rows.filter(candidate => candidate.id !== row.id));
    this.markEdited();
  }

  rerollCoins(row: CoinRow): void {
    const rerolled = rollCoins(row.dice.length, row.multiplier, row.unit);
    this.coinRows.update(coins => coins.map(candidate => (candidate.id === row.id ? { ...rerolled, id: row.id } : candidate)));
  }

  removeCoins(row: CoinRow): void {
    this.coinRows.update(coins => coins.filter(candidate => candidate.id !== row.id));
    this.markEdited();
  }

  clear(): void {
    this.coinRows.set([]);
    this.rows.set([]);
    this.summary.set(undefined);
  }

  copyResults(): void {
    const lines: string[] = [];
    const summary = this.summary();
    const heading =
      summary && summary.troveCount > 1
        ? `Treasure (${summary.troveCount} troves): ${formatMoney(this.total())}`
        : summary
          ? `Treasure trove (Lvl ${formatTierLevels(summary.tier)}, ${summary.style.name}): ${formatMoney(this.total())}`
          : `Treasure: ${formatMoney(this.total())}`;
    lines.push(heading);

    if (this.coinRows().length) {
      lines.push(`Coins: ${formatMoney(this.coinsTotal())}`);
    }

    const tables = this.tables();
    for (const group of this.groups()) {
      lines.push(`${group.title}:`);
      for (const { row } of group.rows) {
        const appraisal = tables ? appraisalsFor(tables[row.kind][row.rarity], row.quality) : undefined;
        const suffix = appraisal ? ` (${formatAppraisalsLine(appraisal)})` : '';
        lines.push(`- ${describeValuable(row)}: ${formatMoney(row.value)}${suffix}`);
      }
    }
    this.clipboard.copy(lines.join('\n'));
  }

  private markEdited(): void {
    if (!this.hasResults()) {
      this.summary.set(undefined);
      return;
    }
    this.summary.update(summary => (summary ? { ...summary, edited: true } : undefined));
  }

  private usedNames(): Set<string> {
    return new Set(this.rows().map(row => row.name).filter(Boolean));
  }

  private toRow(item: TreasureItem): TreasureRow {
    return { ...item, id: this.nextId++ };
  }

  private toCoinRow(coins: TroveCoins): CoinRow {
    return { ...coins, id: this.nextId++ };
  }

  private replaceRow(row: TreasureRow, item: TreasureItem): void {
    this.rows.update(rows => rows.map(candidate => (candidate.id === row.id ? { ...item, id: row.id } : candidate)));
  }

  private loadSettings(): void {
    const stored = readJson(SETTINGS_STORAGE_KEY) as StoredSettings | undefined;
    const tier = TROVE_TIERS.find(candidate => candidate.id === stored?.tierId);
    const style = TROVE_STYLES.find(candidate => candidate.id === stored?.styleId);
    if (tier) {
      this.tier.set(tier);
    }
    if (style) {
      this.style.set(style);
    }
    const coinDice = Number(stored?.coinDice);
    if (Number.isInteger(coinDice)) {
      this.coinDice.set(Math.min(Math.max(coinDice, 0), this.tier().troveDice));
    }
    if (typeof stored?.showDetails === 'boolean') {
      this.showDetails.set(stored.showDetails);
    }
  }

  private saveSettings(): void {
    const settings: StoredSettings = {
      tierId: this.tier().id,
      styleId: this.style().id,
      coinDice: this.coinDice(),
      showDetails: this.showDetails()
    };
    writeJson(SETTINGS_STORAGE_KEY, settings);
  }
}
