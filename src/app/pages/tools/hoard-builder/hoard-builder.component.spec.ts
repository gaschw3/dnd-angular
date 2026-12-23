import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { of } from 'rxjs';

import { HoardBuilderComponent } from './hoard-builder.component';
import { isItem } from 'src/app/models/item';
import { TROVE_STYLES, TROVE_TIERS, TreasureNames } from 'src/app/models/treasure';
import { DndDataService } from 'src/app/shared/services/dnd-data.service';

const readData = (relativePath: string): any =>
  JSON.parse(readFileSync(resolve(process.cwd(), 'src/assets/data', relativePath), 'utf8'));

const itemsData = readData('2024/items.json').filter(isItem);
const namesData: TreasureNames = readData('brew/treasures.json');

describe('HoardBuilderComponent', () => {
  const createComponent = async () => {
    await TestBed.configureTestingModule({
      imports: [HoardBuilderComponent],
      providers: [
        provideRouter([]),
        {
          provide: DndDataService,
          useValue: {
            getItems: () => of(itemsData),
            getTreasureNames: () => of(namesData)
          }
        }
      ]
    }).compileComponents();

    const fixture = TestBed.createComponent(HoardBuilderComponent);
    fixture.detectChanges();
    return fixture;
  };

  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('loads settings, clamps coinDice when tier shrinks, and persists changes', async () => {
    localStorage.setItem(
      'eotcc_hoard_builder_v1',
      JSON.stringify({ tierId: 'veteran', styleId: 'gemstones', coinDice: 4, showDetails: true })
    );

    const fixture = await createComponent();
    const component = fixture.componentInstance;

    expect(component.ready()).toBe(true);
    expect(component.tier().id).toBe('veteran');
    expect(component.style().id).toBe('gemstones');
    expect(component.coinDice()).toBe(4);
    expect(component.itemDiceCount()).toBe(0);
    expect(component.showDetails()).toBe(true);

    // apprentice has 2 trove dice, so coinDice clamps down to 2
    component.setTier(TROVE_TIERS[0]);
    expect(component.coinDice()).toBe(2);
    expect(component.itemDiceCount()).toBe(0);

    component.stepCoinDice(-1);
    expect(component.coinDice()).toBe(1);
    expect(component.itemDiceCount()).toBe(1);

    component.setStyle(TROVE_STYLES[3]);
    component.toggleDetails();
    expect(component.showDetails()).toBe(false);

    const stored = JSON.parse(localStorage.getItem('eotcc_hoard_builder_v1')!);
    expect(stored).toEqual({ tierId: 'apprentice', styleId: 'art-objects', coinDice: 1, showDetails: false });
  });

  it('keeps roll details hidden by default and toggles them in the DOM', async () => {
    const fixture = await createComponent();
    const component = fixture.componentInstance;
    const el: HTMLElement = fixture.nativeElement;

    component.rollSingle('gemstones', 'rare');
    fixture.detectChanges();

    expect(el.querySelector('.tr-row-working')).toBeNull();
    expect(el.querySelector('.tr-group-header a')).toBeNull();

    component.toggleDetails();
    fixture.detectChanges();

    expect(el.querySelector('.tr-row-working')).not.toBeNull();
  });

  it('rerolls value without changing the name, and rerolls name without changing the value', async () => {
    const fixture = await createComponent();
    const component = fixture.componentInstance;

    vi.spyOn(Math, 'random').mockReturnValue(0.1);
    component.rollSingle('gemstones', 'rare');
    const [initial] = component.rows();
    const originalName = initial.name;
    const originalValue = initial.value;

    vi.spyOn(Math, 'random').mockReturnValue(0.95);
    component.rerollValue(initial);
    const [afterValue] = component.rows();
    expect(afterValue.name).toBe(originalName);
    expect(afterValue.value).not.toBe(originalValue);

    const updatedValue = afterValue.value;
    component.rerollName(afterValue);
    const [afterName] = component.rows();
    expect(afterName.value).toBe(updatedValue);
    expect(afterName.name).not.toBe(originalName);
  });

  it('supports rolling, stacking troves, rerolling/removing coins, and clearing stale summaries', async () => {
    const fixture = await createComponent();
    const component = fixture.componentInstance;

    component.setTier(TROVE_TIERS[1]); // Journeyman: 3d6
    component.stepCoinDice(0); // 1 coin die, 2 item dice

    vi.spyOn(Math, 'random').mockReturnValue(0.05); // rolls 1s on d6
    component.rollHoard();
    expect(component.coinRows()).toHaveLength(1);
    expect(component.rows()).toHaveLength(2);
    expect(component.summaryText()).toBe('Journeyman · Balanced');

    component.toggleDetails();
    expect(component.summaryText()).toBe('Journeyman · Balanced · item dice 1 + 1');

    // rerolling coins keeps one coin row and updates total
    const [coinRow] = component.coinRows();
    vi.spyOn(Math, 'random').mockReturnValue(0.95); // rolls 6
    component.rerollCoins(coinRow);
    expect(component.coinRows()[0].total).toBeGreaterThan(coinRow.total);

    // adding a second trove stacks rather than replacing
    component.addHoard();
    expect(component.coinRows()).toHaveLength(2);
    expect(component.summaryText()).toBe('2 troves');

    // removing everything clears summary so no stale heading lingers
    for (const coin of [...component.coinRows()]) {
      component.removeCoins(coin);
    }
    for (const row of [...component.rows()]) {
      component.removeRow(row);
    }
    expect(component.hasResults()).toBe(false);
    expect(component.summaryText()).toBe('');
  });

  it('includes appraisals in the copied summary', async () => {
    const fixture = await createComponent();
    const component = fixture.componentInstance;

    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });

    component.singleQuality.set('superior');
    vi.spyOn(Math, 'random').mockReturnValue(0.5); // rolls 4 on d6 -> 2d6 = 8 * 5 gp = 40 gp * 2 = 80 gp
    component.rollSingle('gemstones', 'rare');
    component.copyResults();

    expect(writeText).toHaveBeenCalledTimes(1);
    const copied = writeText.mock.calls[0][0] as string;
    expect(copied).toContain('Treasure: 80 gp');
    expect(copied).toContain('Gemstones:');
    expect(copied).toContain('Superior rare gemstone');
    expect(copied).toContain('(Loose 20 - 120 gp · Avg 70 gp · Tight 50 - 90 gp)');
  });
});
