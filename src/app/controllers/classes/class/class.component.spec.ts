import { describe, it, expect, beforeEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { ComponentRef } from '@angular/core';
import { provideRouter } from '@angular/router';

import { ClassComponent } from './class.component';
import { RawClassFile, normalizeClass } from 'src/app/models/dnd-class';

const feature = (name: string, level: number, subclassShortName?: string) => ({
  name,
  level,
  subclassShortName,
  className: 'Fighter',
  entries: [`${name} text`]
});

const FIGHTER = normalizeClass({
  class: [{ name: 'Fighter', source: "PHB'24", hd: { number: 1, faces: 10 } }],
  subclass: [
    { name: 'Champion', shortName: 'Champion', source: "PHB'24" },
    { name: 'Battle Master', shortName: 'Battle Master', source: 'XGE' }
  ],
  classFeature: [
    feature('Second Wind', 1),
    feature('Fighter Subclass', 3),
    feature('Extra Attack', 5),
    feature('Subclass Feature', 7)
  ],
  subclassFeature: [
    feature('Improved Critical', 3, 'Champion'),
    feature('Remarkable Athlete', 7, 'Champion'),
    feature('Combat Superiority', 3, 'Battle Master')
  ]
} as unknown as RawClassFile);

describe('ClassComponent', () => {
  let component: ClassComponent;
  let ref: ComponentRef<ClassComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ClassComponent],
      providers: [provideRouter([])]
    }).compileComponents();
    const fixture = TestBed.createComponent(ClassComponent);
    component = fixture.componentInstance;
    ref = fixture.componentRef;
    ref.setInput('dndClass', FIGHTER);
    ref.setInput('selectedSubclasses', ['Champion']);
  });

  const names = () => component.filteredFeatures().map(f => f.name);

  it('lists every class feature alongside the picked subclass', () => {
    expect(names()).toEqual([
      'Second Wind',
      'Fighter Subclass',
      'Improved Critical',
      'Extra Attack',
      'Subclass Feature',
      'Remarkable Athlete'
    ]);
  });

  it('keeps only subclass features and their placeholders when subclass-only is on', () => {
    ref.setInput('subclassOnly', true);
    expect(names()).toEqual(['Fighter Subclass', 'Improved Critical', 'Subclass Feature', 'Remarkable Athlete']);
  });
});
