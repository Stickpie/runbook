export type FileStatus =
  | "awaiting_upload"
  | "uploaded"
  | "parsing"
  | "normalizing"
  | "generating"
  | "ready"
  | "error";

export type FileMeta = {
  id: string;
  filename: string;
  size: number;
  contentType: string;
  status: FileStatus;
  progress: number;
  stage: string;
  error?: string;
  createdAt: string;
  updatedAt: string;
  pageCount?: number;
  procedureCount?: number;
  exampleCount?: number;
  pdfKey: string;
  datasetKey?: string;
};

export type Passage = {
  id: string;
  page: number;
  text: string;
};

export type ProcedureStep = {
  order: number;
  text: string;
  passageIds: string[];
};

export type Procedure = {
  id: string;
  title: string;
  device: string;
  fields: Record<string, string | string[] | number | null>;
  prerequisites: string[];
  steps: ProcedureStep[];
  successCheck: string;
  sourcePassageIds: string[];
};

export type SupportingPassage = {
  stepIndex: number;
  passageIds: string[];
  quote: string;
};

export type SftExample = {
  id: string;
  procedureId: string;
  device: string;
  agentRequest: string;
  referenceResponse: string;
  supportingPassages: SupportingPassage[];
};

export type Dataset = {
  version: 1;
  generatedAt: string;
  source: {
    fileId: string;
    filename: string;
    pageCount: number;
  };
  procedures: Procedure[];
  examples: SftExample[];
  passages: Passage[];
};
