import {
  BookOpen,
  Bot,
  Code2,
  FileText,
  Gamepad2,
  Image as ImageIcon,
  Languages,
  LayoutGrid,
  MessageSquare,
  PenTool,
  Settings,
  Wand2,
} from 'lucide-react';
import type { ViewId } from '../types';

export function ToolIcon({
  id,
  className = 'h-4 w-4',
}: {
  id: ViewId;
  className?: string;
}) {
  switch (id) {
    case 'dashboard':
      return <LayoutGrid className={className} />;
    case 'agent':
      return <Bot className={className} />;
    case 'chat':
      return <MessageSquare className={className} />;
    case 'writer':
      return <PenTool className={className} />;
    case 'study':
      return <BookOpen className={className} />;
    case 'prompts':
      return <Wand2 className={className} />;
    case 'translator':
      return <Languages className={className} />;
    case 'coding':
      return <Code2 className={className} />;
    case 'documents':
      return <FileText className={className} />;
    case 'image-studio':
      return <ImageIcon className={className} />;
    case 'game':
      return <Gamepad2 className={className} />;
    case 'settings':
      return <Settings className={className} />;
  }
}
