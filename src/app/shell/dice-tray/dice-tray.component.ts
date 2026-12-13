import { Component, HostListener, computed, inject, signal } from '@angular/core';
import { IconComponent } from 'src/app/shared/icon/icon.component';
import { faClockRotateLeft, faDiceD20, faRotateRight, faXmark } from '@fortawesome/free-solid-svg-icons';

import { ROLL_KINDS, RollKind, RollMode, decodeRollSpec } from 'src/app/shared/dice/dice';
import { DiceService, RollEntry } from 'src/app/shared/dice/dice.service';

const MODE_LABELS: Readonly<Record<RollMode, string>> = {
  normal: '',
  advantage: 'Advantage',
  disadvantage: 'Disadvantage',
  critical: 'Critical'
};

// Picks up clicks (and Enter/Space) on the roll spans that transformLinks renders for {@dice}, {@damage}, {@hit},
// {@recharge} and {@chance}, and shows the result. Shift/Alt pick advantage, disadvantage or a critical.
@Component({
  selector: 'app-dice-tray',
  imports: [IconComponent],
  templateUrl: './dice-tray.component.html',
  styleUrls: ['./dice-tray.component.scss']
})
export class DiceTrayComponent {
  readonly faDiceD20 = faDiceD20;
  readonly faXmark = faXmark;
  readonly faRotateRight = faRotateRight;
  readonly faClockRotateLeft = faClockRotateLeft;

  private dice = inject(DiceService);

  readonly latest = this.dice.latest;
  readonly history = this.dice.history;
  readonly dismissed = signal(false);
  readonly showHistory = signal(false);

  // read out by screen readers after each roll
  readonly announcement = computed(() => {
    const roll = this.latest();
    if (!roll) {
      return '';
    }
    return [this.titleOf(roll), `rolled ${roll.total}`, this.outcomeOf(roll)].filter(Boolean).join(', ');
  });

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    this.rollFrom(event);
  }

  // the roll spans aren't real buttons (see linkmaker.ts), so give them a button's keys
  @HostListener('document:keydown', ['$event'])
  onDocumentKeydown(event: KeyboardEvent): void {
    if (event.key === 'Enter' || event.key === ' ') {
      this.rollFrom(event);
    }
  }

  private rollFrom(event: MouseEvent | KeyboardEvent): void {
    const target = event.target instanceof Element ? event.target.closest<HTMLElement>('.dice-roll') : null;
    const spec = target?.getAttribute('value');
    if (!target || !spec) {
      return;
    }
    event.preventDefault(); // also keeps Space from scrolling the page
    const { formula, check } = decodeRollSpec(spec);
    const kind = ROLL_KINDS.find(k => target.classList.contains(`dice-roll-${k}`)) ?? 'dice';
    this.dice.roll({
      formula,
      kind,
      label: target.textContent?.trim() || formula,
      context: rollContext(target),
      mode: modeFor(event, kind),
      check
    });
    this.dismissed.set(false);
  }

  reroll(roll: RollEntry): void {
    this.dice.roll(roll.request);
  }

  toggleHistory(): void {
    this.showHistory.update(open => !open);
  }

  clear(): void {
    this.dice.clear();
    this.showHistory.set(false);
  }

  dismiss(): void {
    this.dismissed.set(true);
  }

  titleOf(roll: RollEntry): string {
    const { context, label } = roll.request;
    return context ? `${context} (${label})` : label;
  }

  modeLabel(roll: RollEntry): string {
    return MODE_LABELS[roll.mode];
  }

  // e.g. '+ 3 × 10' after the dice
  extrasText(roll: RollEntry): string {
    const parts: string[] = [];
    if (roll.modifier) {
      parts.push(`${roll.modifier > 0 ? '+' : '−'} ${Math.abs(roll.modifier)}`);
    }
    if (roll.multiplier !== 1) {
      parts.push(`× ${roll.multiplier}`);
    }
    return parts.join(' ');
  }

  outcomeOf(roll: RollEntry): string {
    const check = roll.request.check;
    if (roll.request.kind === 'recharge') {
      return roll.success ? 'Recharged!' : 'Not recharged';
    }
    if (roll.request.kind === 'chance' && check?.atMost !== undefined) {
      return roll.success ? `Yes (${check.atMost} or under)` : `No (over ${check.atMost})`;
    }
    if (roll.natural === 20) {
      return 'Natural 20!';
    }
    if (roll.natural === 1) {
      return 'Natural 1';
    }
    return '';
  }
}

function modeFor(event: MouseEvent | KeyboardEvent, kind: RollKind): RollMode {
  if (event.altKey) {
    return 'disadvantage';
  }
  if (event.shiftKey) {
    return kind === 'damage' ? 'critical' : 'advantage';
  }
  return 'normal';
}

// 'Goblin · Scimitar': the detail pane's title, plus the stat block entry the button sits in
function rollContext(button: Element): string | undefined {
  const title = button.closest('.card')?.querySelector('.detail-header-title')?.textContent?.trim();
  const entryName = button
    .closest('.monster-entry')
    ?.querySelector(':scope > strong')
    ?.textContent?.replace(/\(Recharge[^)]*\)/i, '')
    .replace(/[.\s]+$/, '')
    .trim();
  return [title, entryName].filter(Boolean).join(' · ') || undefined;
}
