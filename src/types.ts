export type DocumentStatus =
  | 'queued'
  | 'processing'
  | 'completed'
  | 'needs_review'
  | 'failed';

export type DocumentKind = 'pdf' | 'image' | 'spreadsheet';

export type FieldConfidence = 'high' | 'medium' | 'low' | 'missing';

export interface LineItem {
  description: string | null;
  quantity: number | null;
  unit_price: number | null;
  amount: number | null;
}

export interface ExtractedInvoice {
  id: string;
  document_id: string;
  invoice_number: string | null;
  invoice_date: string | null;
  supplier_name: string | null;
  customer_name: string | null;
  subtotal: number | null;
  tax: number | null;
  total: number | null;
  currency: string | null;
  line_items: LineItem[];
  confidence: Record<string, FieldConfidence>;
  notes: string | null;
  manually_corrected: boolean;
  updated_at: string;
}

export interface ValidationIssue {
  id: string;
  document_id: string;
  rule_code: string;
  severity: 'error' | 'warning';
  field: string;
  message: string;
  expected_value: string | null;
  actual_value: string | null;
  resolved: boolean;
  created_at: string;
}

export interface CrossVerificationDiscrepancy {
  field: string;
  source_value: string | null;
  target_value: string | null;
  delta?: number;
}

export interface CrossVerification {
  id: string;
  source_doc_id: string;
  target_doc_id: string;
  source_filename?: string;
  target_filename?: string;
  source_kind?: DocumentKind;
  target_kind?: DocumentKind;
  match_type: 'pdf_pdf' | 'pdf_excel' | 'duplicate';
  invoice_number: string;
  status: 'matched' | 'discrepancy' | 'duplicate';
  discrepancies: CrossVerificationDiscrepancy[];
  created_at: string;
}

export interface ProcessingEvent {
  id: string;
  document_id: string;
  stage: string;
  status: string;
  message: string;
  duration_ms: number | null;
  created_at: string;
}

export interface DocumentSummary {
  id: string;
  filename: string;
  mime_type: string;
  file_size: number;
  file_hash: string;
  doc_type: DocumentKind;
  page_count: number;
  sheet_names: string[];
  status: DocumentStatus;
  error_message: string | null;
  processing_ms: number | null;
  ocr_used: boolean;
  created_at: string;
  updated_at: string;
  invoice_number: string | null;
  invoice_date: string | null;
  supplier_name: string | null;
  customer_name: string | null;
  subtotal: number | null;
  tax: number | null;
  total: number | null;
  currency: string | null;
  manually_corrected: boolean;
  issue_count: number;
  error_count: number;
  warning_count: number;
  similarity_score?: number;
}

export interface DocumentDetail extends DocumentSummary {
  raw_text: string | null;
  extraction: ExtractedInvoice | null;
  issues: ValidationIssue[];
  cross_verifications: CrossVerification[];
  history: ProcessingEvent[];
}

export interface SystemMetrics {
  total_documents: number;
  queued: number;
  processing: number;
  completed: number;
  needs_review: number;
  failed: number;
  avg_processing_ms: number;
  ocr_documents: number;
  total_validation_issues: number;
  cross_verifications_total: number;
  cross_verification_discrepancies: number;
  by_type: Record<DocumentKind, number>;
  issue_breakdown: Array<{ rule_code: string; count: number }>;
}

export interface EvaluationSampleResult {
  sample_id: string;
  filename: string;
  doc_type: DocumentKind;
  expected_status: 'completed' | 'needs_review' | 'failed';
  actual_status: DocumentStatus;
  success: boolean;
  processing_ms: number;
  field_matches: Record<string, boolean>;
  field_accuracy: number;
  error?: string;
}

export interface EvaluationReport {
  id: string;
  dataset_size: number;
  success_count: number;
  failure_count: number;
  success_rate: number;
  failure_rate: number;
  overall_accuracy: number;
  avg_processing_ms: number;
  total_ms: number;
  field_accuracy: Record<string, number>;
  results: EvaluationSampleResult[];
  created_at: string;
}

export interface GlobalValidationIssue extends ValidationIssue {
  filename: string;
  doc_type: DocumentKind;
  doc_status: DocumentStatus;
  invoice_number: string | null;
}

export interface GlobalProcessingEvent extends ProcessingEvent {
  filename: string;
  doc_type: DocumentKind;
}
