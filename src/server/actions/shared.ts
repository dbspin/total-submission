"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import {
  dismissInvite,
  restoreInvite,
  revealFolder,
  joinSpace,
  resolveConflict,
  startSharing,
  startSharingMailbox,
  spaceForProject as spaceFor,
  stopSharing,
  syncSpace,
  spaceForProject,
} from "../shared/space";
import { createInvite, joinByCode, peerTick } from "../shared/peer";

const kindOf = (formData: FormData): "project" | "application" =>
  formData.get("kind") === "application" ? "application" : "project";

function done(projectId: string | undefined, message: string, kind: "project" | "application" = "project"): never {
  revalidatePath("/projects");
  revalidatePath("/apply");
  revalidatePath("/settings");
  if (projectId) {
    const base = kind === "application" ? "/apply" : "/projects";
    revalidatePath(`${base}/${projectId}`);
    redirect(`${base}/${projectId}?shared=${encodeURIComponent(message.slice(0, 300))}#shared`);
  }
  redirect(`/settings?shared=${encodeURIComponent(message.slice(0, 300))}#shared`);
}

/** Project page → Share this project: pick the folder it will live in. */
export async function startSharingAction(formData: FormData): Promise<void> {
  const projectId = String(formData.get("project_id") ?? "");
  const kind = kindOf(formData);
  const result = startSharing(projectId, String(formData.get("folder") ?? ""), kind);
  done(projectId, result.message, kind);
}

/** Project page → Share by update file: no folder, the person sends files instead. */
export async function startSharingMailboxAction(formData: FormData): Promise<void> {
  const projectId = String(formData.get("project_id") ?? "");
  const kind = kindOf(formData);
  const result = startSharingMailbox(projectId, kind);
  done(projectId, result.ok ? "Sharing started. Use Send update to make the file to send them." : result.message, kind);
}

/** Project page → Share with a code: no folder; a one-time code to send, and the apps connect directly. */
export async function startSharingCodeAction(formData: FormData): Promise<void> {
  const projectId = String(formData.get("project_id") ?? "");
  const kind = kindOf(formData);
  const result = startSharingMailbox(projectId, kind);
  const space = result.ok ? spaceFor(projectId) : null;
  if (space) createInvite(space.id);
  done(projectId, result.ok ? "Sharing started. Send them the code below." : result.message, kind);
}

/** A new single-use code, for another person or when the first one went unused. */
export async function newShareCodeAction(formData: FormData): Promise<void> {
  const projectId = String(formData.get("project_id") ?? "");
  const space = spaceFor(projectId);
  if (space) createInvite(space.id);
  done(projectId, space ? "Here is a new code." : "This isn't shared.", kindOf(formData));
}

/** Projects or Settings → Have a share code. Waits for the other app to answer. */
export async function joinByCodeAction(formData: FormData): Promise<void> {
  const result = await joinByCode(String(formData.get("code") ?? ""));
  peerTick();
  if (result.ok && result.projectId) done(result.projectId, result.message, result.kind);
  const back = String(formData.get("back") ?? "");
  if (back === "/projects") {
    revalidatePath("/projects");
    redirect(`/projects?shared=${encodeURIComponent(result.message.slice(0, 300))}`);
  }
  revalidatePath("/settings");
  redirect(`/settings?shared=${encodeURIComponent(result.message.slice(0, 400))}#shared`);
}

/** Settings → Join a shared project. `folder` is a pasted location, a picked folder, or a web link. */
export async function joinSharedProjectAction(formData: FormData): Promise<void> {
  const result = joinSpace(String(formData.get("folder") ?? ""));
  if (result.ok && result.projectId) done(result.projectId, result.message, result.kind);
  const back = String(formData.get("back") ?? "");
  if (back === "/projects" && !result.link) {
    revalidatePath("/projects");
    redirect(`/projects?shared=${encodeURIComponent(result.message.slice(0, 300))}`);
  }
  const extra = result.link ? `&shared_link=${encodeURIComponent(result.link)}` : "";
  revalidatePath("/settings");
  redirect(`/settings?shared=${encodeURIComponent(result.message.slice(0, 400))}${extra}#shared`);
}

export async function dismissInviteAction(formData: FormData): Promise<void> {
  dismissInvite(String(formData.get("folder") ?? ""));
  revalidatePath("/projects");
  revalidatePath("/settings");
}

export async function restoreInviteAction(formData: FormData): Promise<void> {
  restoreInvite(String(formData.get("folder") ?? ""));
  revalidatePath("/projects");
  revalidatePath("/settings");
}

export async function syncSharedNowAction(formData: FormData): Promise<void> {
  const projectId = String(formData.get("project_id") ?? "");
  const space = spaceForProject(projectId);
  const result = space ? syncSpace(space.id) : { message: "This project isn't shared." };
  done(projectId, result.message, kindOf(formData));
}

export async function stopSharingAction(formData: FormData): Promise<void> {
  const projectId = String(formData.get("project_id") ?? "");
  stopSharing(projectId);
  done(projectId, "Stopped sharing from this Mac. Nothing here or in the folder was deleted.", kindOf(formData));
}

export async function resolveSharedConflictAction(formData: FormData): Promise<void> {
  const projectId = String(formData.get("project_id") ?? "");
  const choice = formData.get("choice") === "theirs" ? "theirs" : "mine";
  const result = resolveConflict(String(formData.get("conflict_id") ?? ""), choice);
  done(projectId, result.message, kindOf(formData));
}

/** Opens the shared folder in Finder, where the person right-clicks it and shares it. */
export async function revealSharedFolderAction(formData: FormData): Promise<void> {
  const projectId = String(formData.get("project_id") ?? "");
  const space = spaceForProject(projectId);
  if (space) revealFolder(space.folder);
  done(projectId, space ? "Opened the folder in Finder." : "This project isn't shared.", kindOf(formData));
}
