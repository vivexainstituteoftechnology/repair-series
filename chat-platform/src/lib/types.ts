export type ChatRole = "customer" | "partner" | "support" | "admin";

export type ConversationType =
  | "booking"
  | "customer_support"
  | "partner_support";

export type TicketStatus =
  | "open"
  | "assigned"
  | "waiting"
  | "resolved"
  | "closed";

export type MessageType = "text" | "image" | "audio" | "location" | "system";

export type ParticipantInfo = {
  uid: string;
  role: ChatRole;
  name: string;
  active: boolean;
  joinedAt?: number;
  revokedAt?: number;
};

export type ConversationDoc = {
  id: string;
  type: ConversationType;
  bookingId?: string;
  serviceName?: string;
  bookingStatus?: string;
  category?: string;
  categoryLabel?: string;
  status: TicketStatus;
  participantIds: string[];
  revokedPartnerIds?: string[];
  customerId?: string;
  customerName?: string;
  partnerId?: string | null;
  partnerName?: string;
  assignedSupportId?: string | null;
  assignedSupportName?: string | null;
  participants: Record<string, ParticipantInfo>;
  unreadCounts: Record<string, number>;
  lastMessageText?: string;
  lastMessageType?: MessageType;
  lastMessageAt?: number;
  lastSenderId?: string;
  createdAt: number;
  updatedAt: number;
};

export type MessageLocation = {
  lat: number;
  lng: number;
  address?: string;
};

export type MessageDoc = {
  id: string;
  conversationId: string;
  senderId: string;
  senderRole: ChatRole | "system";
  senderName: string;
  type: MessageType;
  text?: string;
  mediaUrl?: string;
  mediaPublicId?: string;
  durationSec?: number;
  location?: MessageLocation;
  createdAt: number;
  deliveredBy?: string[];
  readBy?: string[];
  clientMessageId?: string;
};

export type ChatPresenceDoc = {
  uid: string;
  online: boolean;
  typing?: boolean;
  lastSeenAt: number;
};
