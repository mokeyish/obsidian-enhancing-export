import type { FileFilter } from 'electron';

export interface PropertyGridControlMeta<T = unknown> {
  title: string,
  description?: string,
  default?: T | (() => T)
}

export interface FileSelectDialogMeta extends PropertyGridControlMeta<string> {
  type: 'fileSelectDialog',
  filters?: FileFilter[]
}

export interface DropDownMeta extends PropertyGridControlMeta<string> {
  type: 'dropdown',
  options: {
    name?: string,
    value: string
  }[]
}

export interface CheckboxMeta extends PropertyGridControlMeta<boolean> {
  type: 'checkbox'

}

export interface TextInputMeta extends PropertyGridControlMeta<string> {
  type: 'textInput'
}

export type AnyPropertyGridControl = DropDownMeta | CheckboxMeta | TextInputMeta | FileSelectDialogMeta;


export type PropertyGridMeta = {
  [k: string]: AnyPropertyGridControl
}

export const createDefaultObject = (meta: PropertyGridMeta): Record<string, unknown> => {
  return Object.fromEntries(Object.entries(meta).map(([k, m]) => [k, getDefaultValue(m)]));
};

const getDefaultValue = <T, M extends PropertyGridControlMeta<T>>(meta: M) => {
  if (meta.default) {
    return meta.default instanceof Function ? meta.default() : meta.default;
  }
};