import { ViewportScroller } from '@angular/common';
import { Component, computed, inject, input, output, signal, viewChild } from '@angular/core';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { IconComponent } from 'src/app/shared/icon/icon.component';
import { faChevronDown } from '@fortawesome/free-solid-svg-icons';

import { ArchetypesComponent } from 'src/app/controllers/classes/archetypes/archetypes.component';
import { FeaturesComponent } from 'src/app/controllers/classes/features/features.component';
import { ClassFeature, DndClass } from 'src/app/models/dnd-class';
import { RichTextPipe } from 'src/app/pipes/rich-text.pipe';

@Component({
  imports: [RouterModule, IconComponent, ArchetypesComponent, FeaturesComponent, RichTextPipe],
  selector: 'app-class',
  templateUrl: './class.component.html',
  styleUrls: ['./class.component.scss']
})
export class ClassComponent {
  readonly dndClass = input.required<DndClass>();
  readonly selectedArchetypes = input<string[]>([]);
  readonly selectedArchetypesChange = output<string[]>();
  readonly subclassOnly = input(false);
  readonly subclassOnlyChange = output<boolean>();
  readonly talk = output<string>();
  readonly overviewExpanded = signal(true);
  readonly faChevronDown = faChevronDown;

  readonly featuresCmp = viewChild(FeaturesComponent);

  private viewport = inject(ViewportScroller);
  private router = inject(Router);
  private route = inject(ActivatedRoute);

  readonly prof = computed(() => this.dndClass().startingProficiencies);
  readonly multi = computed(() => this.dndClass().multiclassing);

  readonly filteredFeatures = computed<ClassFeature[]>(() => {
    const cls = this.dndClass();
    const selected = this.selectedArchetypes();
    const subFeatures = selected.length
      ? cls.subclassFeature.filter(f => selected.includes(f.subclassShortName))
      : [];

    const classFeatures = this.subclassOnly() ? cls.classFeature.filter(f => f.grantsSubclassFeature) : cls.classFeature;

    return [...classFeatures, ...subFeatures].sort((a, b) => {
      if (a.level !== b.level) {
        return a.level - b.level;
      }
      const aIsSub = a.subclassShortName ? 1 : 0;
      const bIsSub = b.subclassShortName ? 1 : 0;
      return aIsSub - bIsSub;
    });
  });

  readonly outlineFeatures = computed<ClassFeature[]>(() =>
    this.filteredFeatures().filter(f => !f.subclassShortName || f.header !== 3)
  );

  toggleOverview(): void {
    this.overviewExpanded.update(expanded => !expanded);
  }

  onArchetypesChange(next: string[]): void {
    this.selectedArchetypesChange.emit(next);
  }

  jumpToFeature(id: string): void {
    if (!id) {
      return;
    }
    this.viewport.scrollToAnchor(id);
    this.talk.emit(id);
  }

  onMobileJump(event: Event): void {
    const select = event.target as HTMLSelectElement;
    const id = select.value;
    if (!id) {
      return;
    }
    this.router.navigate([], {
      relativeTo: this.route,
      fragment: id,
      queryParamsHandling: 'preserve'
    });
    this.jumpToFeature(id);
  }
}
