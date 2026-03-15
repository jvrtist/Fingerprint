export interface FingerprintAnalysis {
  similarityScore: number;
  matchStatus: 'Match' | 'No Match' | 'Inconclusive';
  features: {
    loops: number;
    whorls: number;
    arches: number;
    minutiaeCount: number;
  };
  comparisonDetails: string;
  recommendations: string[];
}

export interface FingerprintImage {
  id: string;
  url: string;
  file?: File;
  base64?: string;
}

export interface StoredFingerprint {
  id: string;
  label: string;
  imageData: string;
  createdAt: string;
  ownerId: string;
}
