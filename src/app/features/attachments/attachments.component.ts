import { ChangeDetectionStrategy, Component, ElementRef, HostListener, computed, inject, input, signal, viewChild } from '@angular/core';
import type { MarkerAttachment, TacticalMarker } from '../../core/models/military.model';
import { MilitaryOperationsService } from '../../core/services/military-operations.service';
import { downloadAttachment, isSafeImage, readAttachment } from '../../core/utils/attachments';

/** Photos and files of one marker: thumbnails, add by button or drop, full-size view. */
@Component({
  selector: 'app-attachments',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="box" [class.over]="over()" [class.large]="large()">
      <div class="head">
        <span>Photos and files</span>
        <button (click)="picker.click()" [disabled]="busy()" id="attachment-add">{{ busy() ? 'Adding…' : 'Add…' }}</button>
        <input #picker type="file" multiple hidden (change)="pick(picker)" id="attachment-input" />
      </div>
      @if (marker().attachments.length) {
        <div class="grid">
          @for (a of marker().attachments; track a.id) {
            @if (safe(a.url)) {
              <button class="thumb" (click)="open(a)" [title]="a.name" [attr.aria-label]="'View ' + a.name"><img [src]="a.url" alt="" /></button>
            } @else {
              <button class="file" (click)="open(a)" [title]="a.name"><b>{{ extension(a.name) }}</b><span>{{ a.name }}</span></button>
            }
          }
        </div>
      } @else {
        <p>Drop a photo here or on the marker.</p>
      }
      @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
    </div>

    <dialog #viewer (close)="shownId.set(null)" (click)="$event.target === viewer && viewer.close()" aria-label="Attachment">
      @if (shown(); as a) {
        @if (safe(a.url)) { <img [src]="a.url" [alt]="a.name" /> } @else { <div class="doc">{{ extension(a.name) }}</div> }
        <div class="bar">
          <span>{{ a.name }} <small>{{ a.size }}</small></span>
          <button (click)="download(a)" id="attachment-download">Download</button>
          <button class="danger" (click)="remove(a)" id="attachment-remove">Remove</button>
          <button (click)="viewer.close()" id="attachment-close">Close</button>
        </div>
      }
    </dialog>
  `,
  styles: [`
    .box { border: 1px dashed #30363d; border-radius: 6px; padding: 7px 8px; }
    .box.over { border-color: #00d4ff; background: rgba(0, 212, 255, 0.08); }
    .head { display: flex; align-items: center; justify-content: space-between; font-size: 11px; color: #8b949e; }
    p { margin: 5px 0 0; font-size: 11px; color: #8b949e; }
    .error { color: #f87171; }
    .grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 5px; margin-top: 7px; max-height: 122px; overflow-y: auto; }
    .large .grid { grid-template-columns: repeat(2, 1fr); max-height: none; overflow: visible; }
    .large .thumb { height: 120px; }
    .large .thumb:only-child { grid-column: 1 / -1; height: 200px; }
    button { font: inherit; font-size: 11px; cursor: pointer; border-radius: 5px; border: 1px solid #30363d; background: #161b22; color: #c9d1d9; padding: 3px 9px; }
    button:hover { border-color: #00d4ff; color: #e6edf3; }
    button:focus-visible { outline: 2px solid #00d4ff; outline-offset: 1px; }
    .thumb, .file { padding: 0; height: 56px; min-width: 0; overflow: hidden; }
    .thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
    .file { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px; }
    .file b { font-size: 11px; color: #00d4ff; }
    .file span { width: 100%; padding: 0 4px; box-sizing: border-box; font-size: 9.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    dialog { margin: auto; border: 1px solid #30363d; border-radius: 8px; padding: 0; background: #0d1117; color: #e6edf3; max-width: 92vw; max-height: 92vh; }
    dialog::backdrop { background: rgba(0, 0, 0, 0.75); }
    dialog > img { display: block; max-width: 100%; max-height: calc(92vh - 54px); margin: 0 auto; }
    .doc { padding: 44px 60px; text-align: center; font-size: 26px; color: #00d4ff; }
    .bar { display: flex; align-items: center; gap: 7px; min-width: 380px; padding: 10px 12px; font-size: 12px; }
    .bar span { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .bar button { padding: 5px 11px; }
    small { color: #8b949e; }
    .danger { color: #f87171; }
  `],
})
export class AttachmentsComponent {
  readonly marker = input.required<TacticalMarker>();
  /** Bigger pictures, for windows that are read rather than edited. */
  readonly large = input(false);
  readonly over = signal(false);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly shownId = signal<string | null>(null);
  readonly shown = computed(() => this.marker().attachments.find((a) => a.id === this.shownId()) ?? null);

  private readonly ops = inject(MilitaryOperationsService);
  private readonly viewer = viewChild.required<ElementRef<HTMLDialogElement>>('viewer');

  readonly safe = isSafeImage;
  readonly download = downloadAttachment;

  extension(name: string): string {
    return name.includes('.') ? name.split('.').pop()!.slice(0, 5).toUpperCase() : 'FILE';
  }

  open(a: MarkerAttachment): void {
    this.shownId.set(a.id);
    this.viewer().nativeElement.showModal();
  }

  remove(a: MarkerAttachment): void {
    this.viewer().nativeElement.close();
    this.ops.removeAttachment(this.marker().id, a.id);
  }

  pick(field: HTMLInputElement): void {
    const files = [...(field.files ?? [])];
    field.value = ''; // so the same file can be picked again
    void this.add(files);
  }

  async add(files: File[]): Promise<void> {
    if (!files.length) return;
    const id = this.marker().id;
    this.error.set(null);
    this.busy.set(true);
    const results = await Promise.allSettled(files.map(readAttachment));
    this.busy.set(false);
    this.ops.addAttachments(id, results.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : [])));
    const failed = results.find((r) => r.status === 'rejected') as PromiseRejectedResult | undefined;
    if (failed) this.error.set(failed.reason?.message ?? 'Could not add the file');
  }

  @HostListener('dragover', ['$event'])
  onDragOver(e: DragEvent): void {
    e.preventDefault();
    this.over.set(true);
  }

  @HostListener('dragleave')
  onDragLeave(): void {
    this.over.set(false);
  }

  @HostListener('drop', ['$event'])
  onDrop(e: DragEvent): void {
    e.preventDefault();
    this.over.set(false);
    void this.add([...(e.dataTransfer?.files ?? [])]);
  }
}
