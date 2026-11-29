export type DocumentKind = 'nda' | 'msa' | 'lease' | 'eob' | 'custom';
export type PiiKind = 'person' | 'company' | 'ssn' | 'ein' | 'account' | 'iban' | 'address' | 'email' | 'phone' | 'amount' | 'date' | 'identifier' | 'custom';
export interface Span { start: number; end: number }
export interface PrivacyEntity { token: string; value: string; kind: PiiKind; spans: Span[] }
export type NanoStatus = 'unavailable' | 'available' | 'downloadable' | 'used' | 'error';
export interface ShieldResult { original: string; masked: string; entities: PrivacyEntity[]; elapsedMs: number; warnings: string[]; nanoStatus: NanoStatus }
export interface SampleDocument { id: string; title: string; subtitle: string; kind: DocumentKind; text: string; sensitiveValues: string[] }
export interface WireVerification { safe: boolean; leaks: number; findings: string[] }
export type InferenceMode = 'only_on_device' | 'prefer_on_device' | 'only_in_cloud';
export type AuditRoute = 'local-rules' | 'on-device' | 'cloud';
export type Severity = 'critical' | 'caution' | 'clean';
export interface RiskClause { id: string; title: string; category: string; severity: Severity; score: number; original: string; replacement: string; rationale: string; reference: string; start: number; end: number }
export interface AuditResult { clauses: RiskClause[]; summary: string; route: AuditRoute; elapsedMs: number; model: string; fallbackReason?: string }
export interface WireEvent { id: string; at: string; destination: string; status: 'prepared' | 'blocked' | 'sent' | 'failed' | 'on-device'; payload: string; bytes: number; piiMatches: number; detail: string }
export interface FirebaseStatus { configured: boolean; cloudAllowed: boolean; metadataAllowed: boolean; reason: string }
export interface AuditOptions { mode: InferenceMode; offline: boolean; allowCloud: boolean; kind: DocumentKind; onWire: (event: WireEvent) => void; signal?: AbortSignal }
export interface MemoOptions { title: string; original: string; shield: ShieldResult; audit: AuditResult; acceptedIds: string[]; anonymized: boolean; format: 'md' | 'html' }
export interface AppState { title: string; kind: DocumentKind; sampleId: string; source: string; shield: ShieldResult | null; audit: AuditResult | null; acceptedIds: string[]; selectedClause: string | null; mode: InferenceMode; offline: boolean; cloudReviewed: boolean; busy: boolean; status: string; wire: WireEvent[]; masked: boolean; firebase: FirebaseStatus; nanoStatus: NanoStatus; error: string | null }
export interface WorkbenchActions { onCloudReviewed: (reviewed: boolean) => void; onSample: (id: string) => void; onSource: (text: string) => void; onAnalyze: () => void; onCloudAudit: () => void; onConfirmHybrid: () => void; onOffline: (offline: boolean) => void; onMode: (mode: InferenceMode) => void; onMasked: (masked: boolean) => void; onSelectClause: (id: string) => void; onAccept: (id: string) => void; onExport: (format: 'md' | 'html' | 'pdf', anonymized: boolean) => void; onImport: (file: File) => void; onProtect: (text: string) => void }
export interface Workbench { render: (state: AppState) => void; destroy: () => void }
