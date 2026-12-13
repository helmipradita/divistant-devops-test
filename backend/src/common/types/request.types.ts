import type { Request } from 'express';

export interface AuthenticatedUser {
  id: string;
  username: string;
  role: string;
}

export interface RequestWithContext extends Request {
  requestId?: string;
  cookies: Record<string, string>;
  user?: AuthenticatedUser;
}
