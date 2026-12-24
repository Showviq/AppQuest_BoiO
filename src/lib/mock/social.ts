/** A comment as the shared comments list draws it (components/social/comments.tsx). `ago`: "2h", "now". */
export type Comment = { id: string; user: string; handle: string; text: string; ago: string; author?: boolean; pinned?: boolean; replies?: Comment[] };
