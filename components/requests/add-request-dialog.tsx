"use client"

import type { ComponentProps } from "react"
import type { Genre, Movie } from "tmdb-ts"

import { createRequest } from "@/app/rooms/[roomId]/requests-actions"
import { RequestDialog } from "@/components/requests/request-dialog"

export function AddRequestDialog({
  roomId,
  movie,
  genres,
  requestors,
  onClose,
  onSaved,
  returnFocusRef,
}: Pick<
  ComponentProps<typeof RequestDialog>,
  "roomId" | "requestors" | "onClose" | "onSaved" | "returnFocusRef"
> & {
  movie: Movie
  genres: Genre[]
}) {
  return (
    <RequestDialog
      mode="add"
      roomId={roomId}
      movie={movie}
      genres={genres
        .filter((genre) => movie.genre_ids.includes(genre.id))
        .map(({ name }) => name)}
      requestors={requestors}
      save={createRequest.bind(null, roomId, movie.id)}
      onClose={onClose}
      onSaved={onSaved}
      returnFocusRef={returnFocusRef}
    />
  )
}
