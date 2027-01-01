import { App, Modal, Notice } from 'obsidian';
import lang, { Lang } from '../lang';

export interface MessageBoxOptions {
  message: string;
  title?: string;
  buttons: 'Yes' | 'YesNo' | 'Ok' | 'OkCancel';
  buttonsLabel?: {
    yes?: string;
    no?: string;
    ok?: string;
    cancel?: string;
  };
  buttonsClass?: {
    yes?: string;
    no?: string;
    ok?: string;
    cancel?: string;
  };
  callback?: {
    yes?: () => void;
    no?: () => void;
    ok?: () => void;
    cancel?: () => void;
  };
  /** Texts to offer on extra copy buttons, by button label. */
  copyable?: Record<string, string>;
}

export class MessageBox extends Modal {
  readonly options: MessageBoxOptions;
  readonly lang: Lang;

  constructor(app: App, message: string);
  constructor(app: App, message: string, title?: string);
  constructor(app: App, options: MessageBoxOptions);
  constructor(app: App, options: MessageBoxOptions | string, title?: string) {
    super(app);
    this.options = typeof options === 'string' ? { message: options, buttons: 'Ok', title } : options;
    this.lang = lang.current;
  }
  onOpen(): void {
    const {
      titleEl,
      contentEl,
      lang,
      options: { message, title, buttons, callback, buttonsLabel: label, buttonsClass, copyable },
    } = this;
    if (title) {
      titleEl.setText(title);
    }
    contentEl.createDiv({ text: message, cls: 'ex-message' });
    switch (buttons) {
      case 'Yes':
        contentEl.createEl('div', { cls: ['modal-button-container'], parent: contentEl }, el => {
          el.createEl('button', {
            text: label?.yes ?? lang.messageBox.yes,
            cls: ['mod-cta', buttonsClass?.yes],
            parent: el,
          }).onclick = () => this.call(callback?.yes);
        });
        break;
      case 'YesNo':
        contentEl.createEl('div', { cls: ['modal-button-container'], parent: contentEl }, el => {
          el.createEl('button', {
            text: label?.yes ?? lang.messageBox.yes,
            cls: ['mod-cta', buttonsClass?.yes],
            parent: el,
          }).onclick = () => this.call(callback?.yes);
          el.createEl('button', {
            text: label?.no ?? lang.messageBox.no,
            cls: ['mod-cta', buttonsClass?.no],
            parent: el,
          }).onclick = () => this.call(callback?.no);
        });
        break;
      case 'Ok':
        contentEl.createEl('div', { cls: ['modal-button-container'], parent: contentEl }, el => {
          el.createEl('button', {
            text: label?.ok ?? lang.messageBox.ok,
            cls: ['mod-cta', buttonsClass?.no],
            parent: el,
          }).onclick = () => this.call(callback?.ok);
        });
        break;
      case 'OkCancel':
        contentEl.createEl('div', { cls: ['modal-button-container'], parent: contentEl }, el => {
          el.createEl('button', {
            text: label?.ok ?? lang.messageBox.ok,
            cls: ['mod-cta', buttonsClass?.ok],
            parent: el,
          }).onclick = () => this.call(callback?.ok);
          el.createEl('button', {
            text: label?.cancel ?? lang.messageBox.cancel,
            cls: ['mod-cta', buttonsClass?.cancel],
            parent: el,
          }).onclick = () => this.call(callback?.cancel);
        });
        break;
    }
    const buttonsEl = contentEl.querySelector('.modal-button-container');
    for (const [text, value] of Object.entries(copyable ?? {})) {
      buttonsEl.createEl('button', { text }).onclick = async () => {
        await navigator.clipboard.writeText(value);
        new Notice(lang.messageBox.copied, 1500);
      };
    }
  }
  private call(callback?: () => void): void {
    if (callback) {
      callback();
    }
    this.close();
  }
  onClose() {
    const { contentEl } = this;
    contentEl.empty();
  }
}
