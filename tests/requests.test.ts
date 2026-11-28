import { beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  verifyUser: vi.fn(),
  getUser: vi.fn(),
  from: vi.fn(),
  select: vi.fn(),
  eq: vi.fn(),
  maybeSingle: vi.fn(),
  insert: vi.fn(),
  rpc: vi.fn(),
  getMovie: vi.fn(),
  revalidatePath: vi.fn(),
  order: vi.fn(),
  update: vi.fn(),
  delete: vi.fn(),
  is: vi.fn(),
  not: vi.fn(),
}))

vi.mock("server-only", () => ({}))
vi.mock("@/lib/supabase/server", () => ({ createClient: mocks.createClient }))
vi.mock("@/lib/supabase/user", () => ({ getUser: mocks.getUser }))
vi.mock("@/lib/tmdb/movie", () => ({ getMovie: mocks.getMovie }))
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }))

import {
  createRequest,
  getRequestors,
  markRequestWatched,
  deleteRequest,
  updateRequest,
} from "@/app/rooms/[roomId]/requests-actions"
import { getRequests } from "@/lib/requests/queries"

const roomId = "11111111-1111-4111-8111-111111111111"
const query = {
  select: mocks.select,
  eq: mocks.eq,
  maybeSingle: mocks.maybeSingle,
  insert: mocks.insert,
  order: mocks.order,
  update: mocks.update,
  delete: mocks.delete,
  is: mocks.is,
  not: mocks.not,
}

beforeEach(() => {
  vi.resetAllMocks()
  mocks.verifyUser.mockResolvedValue({
    data: { user: { id: "owner" } },
    error: null,
  })
  mocks.getUser.mockResolvedValue({ id: "owner" })
  mocks.createClient.mockResolvedValue({
    auth: { getUser: mocks.verifyUser },
    from: mocks.from,
    rpc: mocks.rpc,
  })
  mocks.from.mockReturnValue(query)
  mocks.select.mockReturnValue(query)
  mocks.eq.mockReturnValue(query)
  mocks.order.mockReturnValue(query)
  mocks.update.mockReturnValue(query)
  mocks.delete.mockReturnValue(query)
  mocks.is.mockReturnValue(query)
  mocks.not.mockReturnValue(query)
  mocks.maybeSingle.mockResolvedValue({ data: { id: roomId }, error: null })
  mocks.insert.mockResolvedValue({ error: null })
  mocks.rpc.mockResolvedValue({ data: [{ name: "Jamie" }], error: null })
  mocks.getMovie.mockResolvedValue({
    title: "Interstellar",
    poster_path: "/poster.jpg",
    release_date: "2014-11-05",
    genres: [{ id: 878, name: "Science Fiction" }],
  })
})

function form(name: string = " Jamie ") {
  const data = new FormData()
  data.set("requestor", name)
  return data
}

describe("creating movie requests", () => {
  it("verifies room access and saves authoritative movie details with a trimmed requestor", async () => {
    const data = form()
    data.set("title", "Forged movie")
    data.set("owner_id", "someone-else")
    expect(await createRequest(roomId, 157336, {}, data)).toEqual({
      success: true,
    })
    expect(mocks.createClient).toHaveBeenCalledWith({ canWriteCookies: true })
    expect(mocks.eq).toHaveBeenCalledWith("id", roomId)
    expect(mocks.eq).not.toHaveBeenCalledWith("owner_id", expect.anything())
    expect(mocks.getMovie).toHaveBeenCalledWith(157336)
    expect(mocks.insert).toHaveBeenCalledWith({
      room_id: roomId,
      tmdb_id: 157336,
      title: "Interstellar",
      poster_path: "/poster.jpg",
      release_year: 2014,
      genres: ["Science Fiction"],
      requestor_name: "Jamie",
      tags: [],
    })
    expect(mocks.revalidatePath).toHaveBeenCalledWith(`/rooms/${roomId}`)
  })

  it.each(["", "   ", "a".repeat(81)])(
    "rejects invalid requestor names (%s)",
    async (name) => {
      expect(await createRequest(roomId, 1, {}, form(name))).toHaveProperty(
        "requestorError"
      )
      expect(mocks.insert).not.toHaveBeenCalled()
    }
  )

  it("saves tags in selection order after trimming and deduplicating them", async () => {
    const data = form()
    for (const tag of [" Halloween ", "Christmas", "halloween", "  "]) {
      data.append("tags", tag)
    }
    expect(await createRequest(roomId, 1, {}, data)).toEqual({ success: true })
    expect(mocks.insert).toHaveBeenCalledWith(
      expect.objectContaining({ tags: ["Halloween", "Christmas"] })
    )
  })

  it("rejects missing or file requestor values", async () => {
    const data = new FormData()
    expect(await createRequest(roomId, 1, {}, data)).toHaveProperty(
      "requestorError"
    )
    data.set("requestor", new Blob(["Jamie"]), "name.txt")
    expect(await createRequest(roomId, 1, {}, data)).toHaveProperty(
      "requestorError"
    )
    expect(mocks.getMovie).not.toHaveBeenCalled()
  })

  it("accepts 80 unicode characters and missing poster/year", async () => {
    mocks.getMovie.mockResolvedValueOnce({
      title: "Upcoming",
      poster_path: null,
      release_date: "",
      genres: [],
    })
    expect(await createRequest(roomId, 1, {}, form("🎬".repeat(80)))).toEqual({
      success: true,
    })
    expect(mocks.insert).toHaveBeenCalledWith(
      expect.objectContaining({ poster_path: null, release_year: null })
    )
  })

  it.each([0, -1, 1.5, NaN, Infinity, 2_147_483_648])(
    "rejects invalid movie ID %s",
    async (movieId) => {
      expect(await createRequest(roomId, movieId, {}, form())).toHaveProperty(
        "error"
      )
      expect(mocks.getMovie).not.toHaveBeenCalled()
    }
  )

  it("rejects invalid room IDs", async () => {
    expect(await createRequest("bad", 1, {}, form())).toHaveProperty("error")
    expect(mocks.createClient).not.toHaveBeenCalled()
  })

  it.each([null, { id: "unverified" }])(
    "rejects missing or failed authentication",
    async (user) => {
      mocks.verifyUser.mockResolvedValueOnce({
        data: { user },
        error: user ? new Error("invalid session") : null,
      })
      expect(await createRequest(roomId, 1, {}, form())).toHaveProperty("error")
      expect(mocks.from).not.toHaveBeenCalled()
      expect(mocks.getMovie).not.toHaveBeenCalled()
    }
  )

  it("does not fetch movie details or insert when the room is unavailable", async () => {
    mocks.maybeSingle.mockResolvedValueOnce({ data: null, error: null })
    expect(await createRequest(roomId, 1, {}, form())).toEqual({
      error: "This room is unavailable.",
    })
    expect(mocks.getMovie).not.toHaveBeenCalled()
    expect(mocks.insert).not.toHaveBeenCalled()
  })

  it("returns safe errors on provider and database failures without revalidating", async () => {
    mocks.getMovie.mockRejectedValueOnce(new Error("secret provider response"))
    expect(await createRequest(roomId, 1, {}, form())).toEqual({
      error: "We couldn’t save your request. Please try again.",
    })
    mocks.insert.mockResolvedValueOnce({
      error: { message: "private database response" },
    })
    expect(await createRequest(roomId, 1, {}, form())).toEqual({
      error: "We couldn’t save your request. Please try again.",
    })
    expect(mocks.revalidatePath).not.toHaveBeenCalled()
  })
})

describe("reading requests and requestors", () => {
  it("loads names only for the specified room", async () => {
    expect(await getRequestors(roomId)).toEqual({ names: ["Jamie"] })
    expect(mocks.rpc).toHaveBeenCalledWith("get_room_requestors", {
      room_id: roomId,
    })
  })

  it("rejects signed-out and invalid name lookups", async () => {
    expect(await getRequestors("bad")).toHaveProperty("error")
    mocks.verifyUser.mockResolvedValueOnce({
      data: { user: null },
      error: null,
    })
    expect(await getRequestors(roomId)).toHaveProperty("error")
    expect(mocks.rpc).not.toHaveBeenCalled()
  })

  it("returns a usable fallback when name lookup fails", async () => {
    mocks.rpc.mockRejectedValueOnce(new Error("private"))
    expect(await getRequestors(roomId)).toEqual({
      names: [],
      error: expect.stringContaining("still enter a name"),
    })
  })

  it("filters requests by room and orders newest first", async () => {
    mocks.order
      .mockReturnValueOnce(query)
      .mockResolvedValueOnce({ data: [{ id: "request" }], error: null })
    expect(await getRequests(roomId)).toEqual({
      requests: [{ id: "request" }],
      error: null,
    })
    expect(mocks.eq).toHaveBeenCalledWith("room_id", roomId)
    expect(mocks.order).toHaveBeenCalledWith("created_at", { ascending: false })
    expect(mocks.is).toHaveBeenCalledWith("watched_at", null)
  })

  it("loads watched movies separately with most recently watched first", async () => {
    mocks.order
      .mockReturnValueOnce(query)
      .mockResolvedValueOnce({ data: [], error: null })
    expect(await getRequests(roomId, true)).toEqual({
      requests: [],
      error: null,
    })
    expect(mocks.not).toHaveBeenCalledWith("watched_at", "is", null)
    expect(mocks.order).toHaveBeenCalledWith("watched_at", { ascending: false })
  })

  it("does not read requests without authentication", async () => {
    mocks.getUser.mockResolvedValueOnce(null)
    expect(await getRequests(roomId)).toHaveProperty("error")
    expect(mocks.from).not.toHaveBeenCalled()
  })
})

describe.each([
  ["watch", markRequestWatched],
  ["delete", deleteRequest],
  [
    "edit",
    (roomId: string, requestId: string) =>
      updateRequest(roomId, requestId, {}, form()),
  ],
] as const)("managing requests: %s", (action, run) => {
  const requestId = "22222222-2222-4222-8222-222222222222"

  it("scopes mutations to the request and room, then refreshes requests and history", async () => {
    expect(await run(roomId, requestId)).toEqual({ success: true })
    expect(mocks.eq).toHaveBeenCalledWith("id", requestId)
    expect(mocks.eq).toHaveBeenCalledWith("room_id", roomId)
    if (action === "watch") {
      expect(mocks.update).toHaveBeenCalledWith({
        watched_at: expect.stringMatching(/^\d{4}-/),
      })
      expect(mocks.is).toHaveBeenCalledWith("watched_at", null)
      expect(mocks.delete).not.toHaveBeenCalled()
    } else if (action === "delete") {
      expect(mocks.delete).toHaveBeenCalledOnce()
      expect(mocks.update).not.toHaveBeenCalled()
    } else {
      expect(mocks.update).toHaveBeenCalledWith({
        requestor_name: "Jamie",
        tags: [],
      })
      expect(mocks.getMovie).not.toHaveBeenCalled()
    }
    expect(mocks.revalidatePath).toHaveBeenCalledWith(`/rooms/${roomId}`)
    expect(mocks.revalidatePath).toHaveBeenCalledWith(
      `/rooms/${roomId}/history`
    )
  })

  it("rejects invalid IDs without accessing the database", async () => {
    expect(await run("bad", requestId)).toHaveProperty("error")
    expect(await run(roomId, "bad")).toHaveProperty("error")
    expect(mocks.createClient).not.toHaveBeenCalled()
  })

  it.each([null, { id: "unverified" }])(
    "requires verified authentication",
    async (user) => {
      mocks.verifyUser.mockResolvedValueOnce({
        data: { user },
        error: user ? new Error("invalid") : null,
      })
      expect(await run(roomId, requestId)).toHaveProperty("error")
      expect(mocks.from).not.toHaveBeenCalled()
    }
  )

  it("reports missing or unauthorized rows without claiming success", async () => {
    mocks.maybeSingle.mockResolvedValueOnce({ data: null, error: null })
    expect(await run(roomId, requestId)).toEqual({
      error: "This request is no longer available.",
    })
    expect(mocks.revalidatePath).not.toHaveBeenCalled()
  })

  it("handles database and network failures without leaking details", async () => {
    mocks.maybeSingle.mockResolvedValueOnce({
      data: null,
      error: { message: "private" },
    })
    const result = await run(roomId, requestId)
    expect(result).toHaveProperty("error")
    expect(JSON.stringify(result)).not.toContain("private")
    mocks.createClient.mockRejectedValueOnce(new Error("private"))
    expect(await run(roomId, requestId)).toEqual(result)
    expect(mocks.revalidatePath).not.toHaveBeenCalled()
  })
})

it("validates edited fields and saves only the requestor and tags", async () => {
  const requestId = "22222222-2222-4222-8222-222222222222"
  const data = form("  ")
  expect(await updateRequest(roomId, requestId, {}, data)).toHaveProperty(
    "requestorError"
  )
  data.set("requestor", " Cameron ")
  data.set("tags", "invalid\0tag")
  expect(await updateRequest(roomId, requestId, {}, data)).toHaveProperty(
    "tagsError"
  )
  expect(mocks.update).not.toHaveBeenCalled()

  data.set("tags", " Christmas ")
  data.append("tags", "christmas")
  data.set("title", "Forged movie")
  expect(await updateRequest(roomId, requestId, {}, data)).toEqual({
    success: true,
  })
  expect(mocks.update).toHaveBeenCalledExactlyOnceWith({
    requestor_name: "Cameron",
    tags: ["Christmas"],
  })
})
