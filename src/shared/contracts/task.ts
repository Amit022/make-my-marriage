import { z } from "zod";

export const taskId = z.string().regex(/^[a-f\d]{24}$/i);
export const taskStatus = z.enum(["todo", "in_progress", "done"]);
export const taskLabels = { todo: "To do", in_progress: "In progress", done: "Done" } as const;
export const taskInput = z.object({
  title: z.string().trim().min(1).max(160),
  description: z.string().trim().max(4000),
  assigneeId: taskId.nullable(),
  eventId: taskId.nullable(),
  dueDate: z.iso.date().nullable(),
  status: taskStatus,
});
export type TaskInput = z.infer<typeof taskInput>;
export type WeddingTask = TaskInput & { id: string; revision: number };
export type TaskOptions = { owners: { id: string; name: string }[]; events: { id: string; name: string }[] };
export type TaskSummary = { total: number; done: number; overdue: number; nextOverdue: WeddingTask | null };
export type TaskList = { tasks: WeddingTask[]; total: number; overdue: number; hasTasks: boolean; nextCursor: string | null };

export function taskToday(timeZone: string) {
  return new Intl.DateTimeFormat("sv-SE", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}
