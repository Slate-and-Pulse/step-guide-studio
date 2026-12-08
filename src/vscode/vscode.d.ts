/**
 * Minimal strict ambient declarations for the 'vscode' API module so
 * `tsc --noEmit` succeeds offline without requiring `@types/vscode`.
 */
declare module 'vscode' {
  export type Thenable<T> = PromiseLike<T>;

  export interface Disposable {
    dispose(): void;
  }

  export type Event<T> = (
    listener: (e: T) => unknown,
    thisArgs?: unknown,
    disposables?: Disposable[]
  ) => Disposable;

  export interface CancellationToken {
    readonly isCancellationRequested: boolean;
    readonly onCancellationRequested: Event<void>;
  }

  export class Uri {
    readonly scheme: string;
    readonly authority: string;
    readonly path: string;
    readonly query: string;
    readonly fragment: string;
    readonly fsPath: string;
    private constructor();
    with(change: {
      scheme?: string;
      authority?: string;
      path?: string;
      query?: string;
      fragment?: string;
    }): Uri;
    toString(skipEncoding?: boolean): string;
    static file(path: string): Uri;
    static parse(value: string, strict?: boolean): Uri;
    static joinPath(base: Uri, ...pathSegments: string[]): Uri;
  }

  export class Position {
    readonly line: number;
    readonly character: number;
    constructor(line: number, character: number);
  }

  export class Range {
    readonly start: Position;
    readonly end: Position;
    constructor(start: Position, end: Position);
    constructor(startLine: number, startCharacter: number, endLine: number, endCharacter: number);
  }

  export interface TextLine {
    readonly lineNumber: number;
    readonly text: string;
    readonly range: Range;
  }

  export interface TextDocument {
    readonly uri: Uri;
    readonly fileName: string;
    readonly isUntitled: boolean;
    readonly languageId: string;
    readonly version: number;
    readonly isDirty: boolean;
    readonly isClosed: boolean;
    readonly lineCount: number;
    getText(range?: Range): string;
    positionAt(offset: number): Position;
    offsetAt(position: Position): number;
    lineAt(line: number): TextLine;
    save(): Thenable<boolean>;
  }

  export interface TextEditor {
    readonly document: TextDocument;
  }

  export enum ViewColumn {
    Active = -1,
    Beside = -2,
    One = 1,
    Two = 2,
    Three = 3,
  }

  export interface TextDocumentShowOptions {
    viewColumn?: ViewColumn;
    preserveFocus?: boolean;
    preview?: boolean;
    selection?: Range;
  }

  export interface TextDocumentContentChangeEvent {
    readonly range: Range;
    readonly rangeOffset: number;
    readonly rangeLength: number;
    readonly text: string;
  }

  export interface TextDocumentChangeEvent {
    readonly document: TextDocument;
    readonly contentChanges: readonly TextDocumentContentChangeEvent[];
  }

  export class WorkspaceEdit {
    replace(uri: Uri, range: Range, newText: string): void;
    insert(uri: Uri, position: Position, newText: string): void;
    delete(uri: Uri, range: Range): void;
  }

  export interface WorkspaceFolder {
    readonly uri: Uri;
    readonly name: string;
    readonly index: number;
  }

  export interface FileStat {
    type: number;
    ctime: number;
    mtime: number;
    size: number;
  }

  export interface FileSystem {
    readFile(uri: Uri): Thenable<Uint8Array>;
    writeFile(uri: Uri, content: Uint8Array): Thenable<void>;
    createDirectory(uri: Uri): Thenable<void>;
    stat(uri: Uri): Thenable<FileStat>;
  }

  export interface WebviewOptions {
    enableScripts?: boolean;
    localResourceRoots?: readonly Uri[];
  }

  export interface Webview {
    options: WebviewOptions;
    html: string;
    readonly cspSource: string;
    readonly onDidReceiveMessage: Event<unknown>;
    postMessage(message: unknown): Thenable<boolean>;
    asWebviewUri(localResource: Uri): Uri;
  }

  export interface WebviewPanel {
    readonly webview: Webview;
    readonly active: boolean;
    readonly visible: boolean;
    readonly onDidDispose: Event<void>;
    readonly onDidChangeViewState: Event<{ readonly webviewPanel: WebviewPanel }>;
    reveal(viewColumn?: number, preserveFocus?: boolean): void;
    dispose(): void;
  }

  export interface CustomTextEditorProvider {
    resolveCustomTextEditor(
      document: TextDocument,
      webviewPanel: WebviewPanel,
      token: CancellationToken
    ): Thenable<void> | void;
  }

  export interface CustomEditorRegistrationOptions {
    webviewOptions?: {
      retainContextWhenHidden?: boolean;
      enableFindWidget?: boolean;
    };
    supportsMultipleEditorsPerDocument?: boolean;
  }

  export class TabInputText {
    readonly uri: Uri;
    constructor(uri: Uri);
  }

  export class TabInputCustom {
    readonly uri: Uri;
    readonly viewType: string;
    constructor(uri: Uri, viewType: string);
  }

  export interface Tab {
    readonly label: string;
    readonly input: TabInputText | TabInputCustom | unknown;
  }

  export interface TabGroup {
    readonly isActive: boolean;
    readonly activeTab: Tab | undefined;
    readonly tabs: readonly Tab[];
  }

  export interface TabGroups {
    readonly activeTabGroup: TabGroup;
    readonly all: readonly TabGroup[];
  }

  export interface SaveDialogOptions {
    defaultUri?: Uri;
    saveLabel?: string;
    filters?: Record<string, string[]>;
    title?: string;
  }

  export interface OpenDialogOptions {
    defaultUri?: Uri;
    canSelectFiles?: boolean;
    canSelectFolders?: boolean;
    canSelectMany?: boolean;
    openLabel?: string;
    filters?: Record<string, string[]>;
    title?: string;
  }

  export interface InputBoxOptions {
    title?: string;
    prompt?: string;
    value?: string;
    placeHolder?: string;
    validateInput?: (value: string) => string | undefined | null;
  }

  export interface ExtensionContext {
    readonly subscriptions: { push(...items: Disposable[]): number };
    readonly extensionUri: Uri;
    readonly extensionPath: string;
    readonly globalState: {
      get<T>(key: string): T | undefined;
      update(key: string, value: unknown): Thenable<void>;
    };
    asAbsolutePath(relativePath: string): string;
  }

  export namespace window {
    export const activeTextEditor: TextEditor | undefined;
    export const tabGroups: TabGroups | undefined;
    export function registerCustomEditorProvider(
      viewType: string,
      provider: CustomTextEditorProvider,
      options?: CustomEditorRegistrationOptions
    ): Disposable;
    export function showSaveDialog(options?: SaveDialogOptions): Thenable<Uri | undefined>;
    export function showOpenDialog(options?: OpenDialogOptions): Thenable<Uri[] | undefined>;
    export function showInputBox(options?: InputBoxOptions): Thenable<string | undefined>;
    export function showQuickPick<T extends { label: string; description?: string; detail?: string }>(
      items: readonly T[],
      options?: { title?: string; placeHolder?: string }
    ): Thenable<T | undefined>;
    export function showTextDocument(
      document: TextDocument | Uri,
      options?: TextDocumentShowOptions
    ): Thenable<TextEditor>;
    export function showInformationMessage<T extends string>(
      message: string,
      ...items: T[]
    ): Thenable<T | undefined>;
    export function showWarningMessage<T extends string>(
      message: string,
      ...items: T[]
    ): Thenable<T | undefined>;
    export function showErrorMessage<T extends string>(
      message: string,
      ...items: T[]
    ): Thenable<T | undefined>;
  }

  export namespace workspace {
    export const fs: FileSystem;
    export const workspaceFolders: readonly WorkspaceFolder[] | undefined;
    export const textDocuments: readonly TextDocument[];
    export const onDidChangeTextDocument: Event<TextDocumentChangeEvent>;
    export function openTextDocument(uri: Uri): Thenable<TextDocument>;
    export function applyEdit(edit: WorkspaceEdit): Thenable<boolean>;
    export function getWorkspaceFolder(uri: Uri): WorkspaceFolder | undefined;
    export function asRelativePath(
      pathOrUri: string | Uri,
      includeWorkspaceFolder?: boolean
    ): string;
    export function findFiles(
      include: string,
      exclude?: string | null,
      maxResults?: number
    ): Thenable<Uri[]>;
  }

  export namespace commands {
    export function registerCommand(
      command: string,
      callback: (...args: unknown[]) => unknown,
      thisArg?: unknown
    ): Disposable;
    export function executeCommand<T = unknown>(
      command: string,
      ...rest: unknown[]
    ): Thenable<T>;
  }

  export namespace env {
    export const clipboard: {
      readText(): Thenable<string>;
      writeText(value: string): Thenable<void>;
    };
    export function openExternal(target: Uri): Thenable<boolean>;
  }

  export class LanguageModelTextPart {
    value: string;
    constructor(value: string);
  }

  export class LanguageModelToolResult {
    content: Array<LanguageModelTextPart | unknown>;
    constructor(content: Array<LanguageModelTextPart | unknown>);
  }

  export interface LanguageModelToolInvocationOptions<T> {
    input: T;
    toolInvocationToken?: unknown;
  }

  export interface LanguageModelToolInvocationPrepareOptions<T> {
    input: T;
  }

  export interface PreparedToolInvocation {
    invocationMessage?: string;
    confirmationMessages?: {
      title: string;
      message: string;
    };
  }

  export interface LanguageModelTool<T> {
    invoke(
      options: LanguageModelToolInvocationOptions<T>,
      token: CancellationToken
    ): Thenable<LanguageModelToolResult>;
    prepareInvocation?(
      options: LanguageModelToolInvocationPrepareOptions<T>,
      token: CancellationToken
    ): Thenable<PreparedToolInvocation | undefined> | PreparedToolInvocation | undefined;
  }

  export namespace lm {
    export function registerTool<T>(
      name: string,
      tool: LanguageModelTool<T>
    ): Disposable;
  }
}
