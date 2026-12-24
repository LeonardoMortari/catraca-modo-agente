export type EventStatus = 'draft' | 'published' | 'cancelled';

export interface EventRecord {
  id: string;
  organizerId: string;
  name: string;
  startsAt: string;
  location: string;
  capacity: number;
  priceCents: number;
  status: EventStatus;
  createdAt: string;
  updatedAt: string;
}

export interface PublicEventDTO {
  id: string;
  name: string;
  startsAt: string;
  location: string;
  capacity: number;
  priceCents: number;
  availableSeats: number;
}
