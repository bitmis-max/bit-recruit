export type AssigneeStatus = "pending" | "done" | "missed";
export type Assignee = { member_id: string; status: AssigneeStatus; note: string | null; completed_at: string | null };
export type TaskKind = "general" | "engagement" | "avatar";
export type Task = { id: string; title: string; description: string | null; due_at: string; status: "open" | "closed"; kind: TaskKind; team_id: string | null; post_url: string | null; frame_id: string | null; task_assignees: Assignee[] };
export type Member = { id: string; full_name: string; team_id: string | null; is_active: boolean };

export const kindLabel: Record<TaskKind, string> = { general: "Việc thường", engagement: "Tương tác bài viết", avatar: "Thay avatar" };
