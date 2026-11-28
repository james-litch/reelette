"use server"

import { revalidatePath } from "next/cache"
import { z } from "zod"

import { isRoomId } from "@/lib/rooms/types"
import {
  REQUESTOR_NAME_MAX_LENGTH,
  type RequestActionResult,
  type RequestFormState,
} from "@/lib/requests/types"
import { createClient } from "@/lib/supabase/server"
import { getMovie } from "@/lib/tmdb/movie"

const uuidSchema = z.string().refine(isRoomId)
const createRequestIdsSchema = z.object({
  roomId: uuidSchema,
  movieId: z.int32().positive(),
})
const requestIdsSchema = z.object({
  roomId: uuidSchema,
  requestId: uuidSchema,
})

const requestorRequired = "Enter a requestor name."
const invalidTag = "Enter tags as text."
const tagSchema = z
  .string({ error: invalidTag })
  .refine((tag) => !tag.includes("\0"), invalidTag)
  .trim()

const requestFieldsSchema = z.object({
  requestor_name: z
    .string({ error: requestorRequired })
    .trim()
    .min(1, requestorRequired)
    .max(
      REQUESTOR_NAME_MAX_LENGTH,
      `Use ${REQUESTOR_NAME_MAX_LENGTH} characters or fewer.`
    ),
  tags: z.array(tagSchema).transform((tags) => {
    const uniqueTags = new Map<string, string>()
    for (const tag of tags) {
      const key = tag.toLowerCase()
      if (tag && !uniqueTags.has(key)) uniqueTags.set(key, tag)
    }
    return [...uniqueTags.values()]
  }),
})

export async function getRequestors(roomId: string): Promise<{
  names: string[]
  error?: string
}> {
  const failure = {
    names: [],
    error:
      "Previous requestor names couldn’t be loaded. You can still enter a name.",
  }
  if (!uuidSchema.safeParse(roomId).success) return failure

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
  if (!uuidSchema.safeParse(roomId).success) return []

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
  const result = requestFieldsSchema.safeParse({
    requestor_name: formData.get("requestor"),
    tags: formData.getAll("tags"),
  })
  if (result.success) return { fields: result.data }

  const { fieldErrors } = z.flattenError(result.error)
  if (fieldErrors.requestor_name) {
    return { requestorError: fieldErrors.requestor_name[0] }
  }
  return { tagsError: fieldErrors.tags?.[0] }
}

export async function createRequest(
  roomId: string,
  movieId: number,
  _previousState: RequestFormState,
  formData: FormData
): Promise<RequestFormState> {
  const failure = { error: "We couldn’t save your request. Please try again." }
  if (!createRequestIdsSchema.safeParse({ roomId, movieId }).success)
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
  if (!requestIdsSchema.safeParse({ roomId, requestId }).success) return failure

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
  if (!requestIdsSchema.safeParse({ roomId, requestId }).success) return failure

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
