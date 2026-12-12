import { Directive, ElementRef, inject, output, type OnDestroy, type OnInit } from '@angular/core';

/** Element-strażnik na końcu listy: emituje, gdy wchodzi w obszar widoczny (infinite scroll). */
@Directive({ selector: '[appInfiniteScroll]' })
export class InfiniteScroll implements OnInit, OnDestroy {
  readonly appInfiniteScroll = output<true>();
  private readonly el = inject<ElementRef<HTMLElement>>(ElementRef);
  private observer?: IntersectionObserver;

  ngOnInit(): void {
    if (typeof IntersectionObserver === 'undefined') return;
    this.observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) this.appInfiniteScroll.emit(true);
      },
      { rootMargin: '300px' },
    );
    this.observer.observe(this.el.nativeElement);
  }

  ngOnDestroy(): void {
    this.observer?.disconnect();
  }
}
