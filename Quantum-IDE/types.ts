export enum AgentName {
  Ahmed = 'أحمد',
  Omar = 'عُمر',
  Leila = 'ليلى',
  Sami = 'سامي',
  Yousef = 'يوسف',
  Sara = 'سارة',
  Nour = 'نور',
  Ziad = 'زياد',
  Rana = 'رنا',
  Karim = 'كريم',
  Fahd = 'فهد',
  Huda = 'هدى',
}

export enum AgentStatus {
  Idle = 'في الانتظار',
  Thinking = 'يفكر...',
  Working = 'يعمل...',
  Reviewing = 'يراجع...',
  Fixing = 'يصلح الأخطاء...',
  Done = 'اكتمل',
  Error = 'خطأ',
}

export interface Agent {
  name: AgentName;
  role: string;
  avatar: string;
  prompt: string;
}

export interface AgentStatusUpdate {
  name: AgentName;
  status: AgentStatus;
  message?: string;
}

export interface Message {
  agent: AgentName | 'System' | 'User';
  content: string;
  timestamp: string;
}

export interface ProjectFile {
  path: string;
  content: string;
}

export enum ProjectStage {
  Idle = 'Idle',
  Planning = 'التخطيط',
  Development = 'التطوير',
  Testing = 'الاختبار',
  Packaging = 'التغليف',
  Complete = 'اكتمل',
}

export interface Task {
  agent: AgentName;
  description: string;
  context: string;
}

export interface ProjectState {
  prompt: string;
  projectName: string;
  isLoading: boolean;
  currentStage: ProjectStage;
  messages: Message[];
  agentStatuses: Record<AgentName, AgentStatusUpdate>;
  downloadUrl: string | null;
  files: ProjectFile[];
  currentTask: string | null;
  fixesLog: string;
}
