export type EditionType = 'morning' | 'evening' | 'saturday-review' | 'sunday-preview';

export interface SourceLink {
  id: string;
  title: string;
  publisher: string;
  url: string;
  kind: 'primary' | 'reporting' | 'analysis';
}

export interface Chapter {
  id: string;
  title: string;
  eyebrow: string;
  summary: string;
  whyItMatters: string;
  startSeconds: number;
  durationSeconds: number;
  sources: SourceLink[];
}

export interface Episode {
  id: string;
  type: EditionType;
  editionNumber: number;
  publishedAt: string;
  title: string;
  editorNote: string;
  durationSeconds: number;
  audioUrl?: string;
  downloadUrl?: string;
  chapters: Chapter[];
}

export type FeedbackSignal =
  | 'more-like-this'
  | 'less-like-this'
  | 'too-basic'
  | 'too-technical'
  | 'already-knew'
  | 'needs-context';
