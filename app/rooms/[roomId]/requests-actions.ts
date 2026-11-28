"use server"

import { revalidatePath } from "next/cache"

import { isRoomId } from "@/lib/rooms/types"
import {
  REQUESTOR_NAME_MAX_LENGTH,
  type RequestActionResult,
  type RequestFormState,
} from "@/lib/requests/types"
import { createClient } from "@/lib/supabase/server"
import { getMovie } from "@/lib/tmdb/movie"

export async function getRequestors(roomId: string): Promise<{
  names: string[]
  error?: string
}> {
  const failure = {
    names: [],
    error:
      "Previous requestor names couldn’t be loaded. You can still enter a name.",
  }
  if (typeof roomId !== "string" || !isRoomId(roomId)) return failure

  try {
    const supabase = await createClient({ canWriteCookies: true })
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser()
    if (authError || !user) return failure

    const { data, error } = await supabase.rpc("get_room_requestors", {
      room_id: roomId,
    })
    return error ? failure : { names: data.map(({ name }) => name) }
  } catch {
    return failure
  }
}

export async function getRequestTags(roomId: string): Promise<string[]> {
  if (typeof roomId !== "string" || !isRoomId(roomId)) return []

  try {
    const supabase = await createClient({ canWriteCookies: true })
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser()
    if (authError || !user) return []

    const { data, error } = await supabase.rpc("get_room_request_tags", {
      room_id: roomId,
    })
    return error ? [] : data.map(({ name }) => name)
  } catch {
    return []
  }
}

function parseRequestFields(formData: FormData) {
  const value = formData.get("requestor")
  const requestor = typeof value === "string" ? value.trim() : ""
  if (!requestor) return { requestorError: "Enter a requestor name." }
  if (Array.from(requestor).length > REQUESTOR_NAME_MAX_LENGTH) {
    return {
      requestorError: `Use ${REQUESTOR_NAME_MAX_LENGTH} characters or fewer.`,
    }
  }

  const tags = new Map<string, string>()
  for (const value of formData.getAll("tags")) {
    if (typeof value !== "string" || value.includes("\0")) {
      return { tagsError: "Enter tags as text." }
    }
    const tag = value.trim()
    const key = tag.toLowerCase()
    if (tag && !tags.has(key)) tags.set(key, tag)
  }

  return { fields: { requestor_name: requestor, tags: [...tags.values()] } }
}

export async function createRequest(
  roomId: string,
  movieId: number,
  _previousState: RequestFormState,
  formData: FormData
): Promise<RequestFormState> {
  const failure = { error: "We couldn’t save your request. Please try again." }
  if (
    typeof roomId !== "string" ||
    !isRoomId(roomId) ||
    !Number.isSafeInteger(movieId) ||
    movieId < 1 ||
    movieId > 2_147_483_647
  )
    return failure

  const { fields, ...errors } = parseRequestFields(formData)
  if (!fields) return errors

  try {
    const supabase = await createClient({ canWriteCookies: true })
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser()
    if (authError || !user)
      return { error: "Please sign in before adding a request." }

    const { data: room, error: roomError } = await supabase
      .from("rooms")
      .select("id")
      .eq("id", roomId)
      .maybeSingle()
    if (roomError || !room) return { error: "This room is unavailable." }

    // Resolve movie details on the server instead of trusting submitted metadata.
    const movie = await getMovie(movieId)
    const year = movie.release_date?.match(/^\d{4}/)?.[0]
    const { error } = await supabase.from("movie_requests").insert({
      room_id: roomId,
      tmdb_id: movieId,
      title: movie.title,
      poster_path: movie.poster_path || null,
      genres: movie.genres.map(({ name }) => name),
      release_year: year ? Number(year) : null,
      ...fields,
    })
    if (error) return failure
  } catch {
    return failure
  }

  revalidatePath(`/rooms/${roomId}`)
  return { success: true }
}

export async function updateRequest(
  roomId: string,
  requestId: string,
  _previousState: RequestFormState,
  formData: FormData
): Promise<RequestFormState> {
  const failure = { error: "We couldn’t save your request. Please try again." }
  if (
    typeof roomId !== "string" ||
    !isRoomId(roomId) ||
    typeof requestId !== "string" ||
    !isRoomId(requestId)
  )
    return failure

  const { fields, ...errors } = parseRequestFields(formData)
  if (!fields) return errors

  try {
    const supabase = await createClient({ canWriteCookies: true })
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser()
    if (authError || !user)
      return { error: "Please sign in to manage requests." }

    // Room participation is enforced by RLS, and both IDs scope the update.
    const { data, error } = await supabase
      .from("movie_requests")
      .update(fields)
      .eq("id", requestId)
      .eq("room_id", roomId)
      .select("id")
      .maybeSingle()
    if (error) return failure
    if (!data) return { error: "This request is no longer available." }
  } catch {
    return failure
  }

  revalidatePath(`/rooms/${roomId}`)
  revalidatePath(`/rooms/${roomId}/history`)
  return { success: true }
}

async function manageRequest(
  roomId: string,
  requestId: string,
  action: "watch" | "delete"
): Promise<RequestActionResult> {
  const failure = {
    error:
      action === "watch"
        ? "We couldn’t mark this movie as watched. Please try again."
        : "We couldn’t delete this request. Please try again.",
  }
  if (
    typeof roomId !== "string" ||
    !isRoomId(roomId) ||
    typeof requestId !== "string" ||
    !isRoomId(requestId)
  )
    return failure

  try {
    const supabase = await createClient({ canWriteCookies: true })
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser()
    if (authError || !user)
      return { error: "Please sign in to manage requests." }

    // RLS checks room participation. Both IDs scope the mutation to this room.
    const table = supabase.from("movie_requests")
    const mutation =
      action === "watch"
        ? table
            .update({ watched_at: new Date().toISOString() })
            .is("watched_at", null)
        : table.delete()
    const { data, error } = await mutation
      .eq("id", requestId)
      .eq("room_id", roomId)
      .select("id")
      .maybeSingle()
    if (error) return failure
    if (!data) return { error: "This request is no longer available." }
  } catch {
    return failure
  }

  revalidatePath(`/rooms/${roomId}`)
  revalidatePath(`/rooms/${roomId}/history`)
  return { success: true }
}

export async function markRequestWatched(roomId: string, requestId: string) {
  return manageRequest(roomId, requestId, "watch")
}

export async function deleteRequest(roomId: string, requestId: string) {
  return manageRequest(roomId, requestId, "delete")
}
