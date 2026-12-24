export type UserRole = 'organizer' | 'participant';

export interface SessionUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
}

declare module 'fastify' {
  interface FastifyRequest {
    user: SessionUser | null;
  }
}
