import { redirect } from 'next/navigation';
import Sidebar from '@/components/Sidebar';
import { currentUser } from '@/lib/auth';

export default async function AppShell({ children }: { children: React.ReactNode }) {
  if (!(await currentUser())) redirect('/login');
  return (
    <div className="flex h-screen overflow-hidden">
      <Sidebar />
      <div className="flex-1 overflow-y-auto">{children}</div>
    </div>
  );
}
