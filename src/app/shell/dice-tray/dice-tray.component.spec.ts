import { describe, it, expect, beforeEach } from 'vitest';
import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { DiceTrayComponent } from './dice-tray.component';
import { DiceService } from 'src/app/shared/dice/dice.service';
import { RichTextPipe } from 'src/app/pipes/rich-text.pipe';

// renders tagged text exactly as the app does ([innerHtml] + richText, through Angular's sanitizer)
@Component({
  imports: [DiceTrayComponent, RichTextPipe],
  template: `<div class="page" [innerHtml]="text() | richText"></div><app-dice-tray />`
})
class HostComponent {
  readonly text = signal('');
}

describe('DiceTrayComponent', () => {
  let fixture: ComponentFixture<HostComponent>;
  let dice: DiceService;

  const render = (text: string): HTMLElement => {
    fixture.componentInstance.text.set(text);
    fixture.detectChanges();
    return fixture.nativeElement.querySelector('.page');
  };
  const rolls = (page: HTMLElement) => Array.from(page.querySelectorAll('.dice-roll'));

  const click = (target: Element, init: MouseEventInit = {}) =>
    target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ...init }));

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [HostComponent] }).compileComponents();
    fixture = TestBed.createComponent(HostComponent);
    dice = TestBed.inject(DiceService);
    fixture.detectChanges();
  });

  it('keeps roll markup through the sanitizer', () => {
    const page = render('{@atk mw} {@hit 4} to hit, {@h}5 ({@damage 1d6 + 2}) slashing. {@recharge 5} {@chance 25}');
    expect(rolls(page).map(el => el.getAttribute('value'))).toEqual(['1d20+4', '1d6 + 2', '1d6|>=5', '1d100|<=25']);
    expect(rolls(page).every(el => el.getAttribute('role') === 'button' && el.getAttribute('tabindex') === '0')).toBe(true);
  });

  it('rolls an attack and names the stat block entry it came from', () => {
    const page = render(
      '<div class="card"><h2 class="detail-header-title">Goblin</h2>' +
        '<div class="monster-entry"><strong>Scimitar.</strong><p>{@atk mw} {@hit 4} to hit</p></div></div>'
    );
    click(rolls(page)[0]);

    expect(dice.latest()?.request).toMatchObject({
      formula: '1d20+4',
      kind: 'attack',
      label: '+4',
      context: 'Goblin · Scimitar',
      mode: 'normal'
    });
  });

  it('uses Shift for a critical on damage and advantage on attacks, Alt for disadvantage', () => {
    const [damage, attack] = rolls(render('{@damage 2d6} {@hit 3}'));

    click(damage, { shiftKey: true });
    expect(dice.latest()?.mode).toBe('critical');
    expect(dice.latest()?.dice.length).toBe(4);

    click(attack, { shiftKey: true });
    expect(dice.latest()?.mode).toBe('advantage');

    click(attack, { altKey: true });
    expect(dice.latest()?.mode).toBe('disadvantage');
  });

  it('rolls from the keyboard with Enter or Space', () => {
    const [roll] = rolls(render('{@damage 1d8}'));
    const space = new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true });
    roll.dispatchEvent(space);
    expect(dice.latest()?.request.formula).toBe('1d8');
    expect(space.defaultPrevented).toBe(true); // no page scroll

    roll.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(dice.history().length).toBe(2);
  });

  it('passes recharge and chance checks through to the roll', () => {
    const [recharge, chance] = rolls(render('Fire Breath {@recharge 5} with a {@chance 25} chance'));

    click(recharge);
    expect(dice.latest()?.request).toMatchObject({ kind: 'recharge', check: { atLeast: 5 } });
    expect(typeof dice.latest()?.success).toBe('boolean');

    click(chance);
    expect(dice.latest()?.request).toMatchObject({ kind: 'chance', check: { atMost: 25 } });
  });

  it('ignores clicks that are not on a roll', () => {
    const page = render('Takes {@condition Prone} and {@i no} dice');
    click(page.querySelector('em')!);
    expect(dice.latest()).toBeUndefined();
  });

  it('shows the latest roll until dismissed, and again on the next roll', () => {
    const [roll] = rolls(render('{@dice 1d4 × 10}'));
    const tray = () => fixture.nativeElement.querySelector('.dice-tray');
    const trayComponent = fixture.debugElement.children[1].componentInstance as DiceTrayComponent;

    click(roll);
    fixture.detectChanges();
    expect(tray()).not.toBeNull();
    expect(Number(fixture.nativeElement.querySelector('.dice-tray-total').textContent) % 10).toBe(0);

    trayComponent.dismiss();
    fixture.detectChanges();
    expect(tray()).toBeNull();

    click(roll);
    fixture.detectChanges();
    expect(tray()).not.toBeNull();
  });
});
