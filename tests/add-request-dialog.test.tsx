// @vitest-environment jsdom

import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react"
import type { Movie } from "tmdb-ts"
import { afterEach, expect, it, vi } from "vitest"

const { createRequest, getRequestTags } = vi.hoisted(() => ({
  createRequest: vi.fn(),
  getRequestTags: vi.fn(),
}))
vi.mock("@/app/rooms/[roomId]/requests-actions", () => ({
  createRequest,
  getRequestTags,
}))

import { AddRequestDialog } from "@/components/requests/add-request-dialog"

const movie: Movie = {
  id: 1,
  title: "Interstellar",
  original_title: "Interstellar",
  original_language: "en",
  overview: "",
  poster_path: "",
  backdrop_path: "",
  release_date: "2014-11-05",
  genre_ids: [],
  adult: false,
  video: false,
  popularity: 0,
  vote_average: 0,
  vote_count: 0,
}

afterEach(() => {
  cleanup()
  vi.resetAllMocks()
  vi.unstubAllGlobals()
})

it("submits selected and newly typed tags and omits removed tags", async () => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  )
  getRequestTags.mockResolvedValue(["Christmas", "Halloween"])
  createRequest.mockResolvedValue({ success: true })
  render(
    <AddRequestDialog
      roomId="room"
      movie={movie}
      genres={[]}
      requestors={{ names: [], loading: false }}
      onClose={vi.fn()}
      onSaved={vi.fn()}
      returnFocusRef={{ current: null }}
    />
  )

  const [requestor, tags] = screen.getAllByRole("combobox")
  expect(requestor).toBe(screen.getByLabelText("Requestor name"))
  expect(tags).toBe(screen.getByLabelText("Tags"))
  expect(tags.getAttribute("placeholder")).toBe("e.g. Christmas, Halloween")
  fireEvent.change(requestor, { target: { value: "Jamie" } })

  fireEvent.mouseDown(tags)
  fireEvent.click(await screen.findByRole("option", { name: "Christmas" }))
  fireEvent.mouseDown(tags)
  fireEvent.click(await screen.findByRole("option", { name: "Halloween" }))
  fireEvent.click(screen.getByRole("button", { name: "Remove Halloween" }))

  fireEvent.input(tags, {
    target: { value: "Movie night" },
    inputType: "insertText",
  })
  await screen.findByRole("option", { name: "Add “Movie night”" })
  fireEvent.keyDown(tags, { key: "Enter" })
  await screen.findByRole("button", { name: "Remove Movie night" })

  fireEvent.click(screen.getByRole("button", { name: "Add request" }))
  await waitFor(() => expect(createRequest).toHaveBeenCalledOnce())
  const data: FormData = createRequest.mock.calls[0][3]
  expect(data.get("requestor")).toBe("Jamie")
  expect(data.getAll("tags")).toEqual(["Christmas", "Movie night"])
})
