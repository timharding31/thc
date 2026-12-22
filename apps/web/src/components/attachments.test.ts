import { describe, expect, it } from "vitest"
import { isImageFile } from "./Composer"
import { mediaPictures } from "./Markdown"
import { splitMedia } from "../lib/transcript"

describe("isImageFile", () => {
  it("recognizes image MIME types and extensions", () => {
    expect(isImageFile(new File(["x"], "shot.png", { type: "image/png" }))).toBe(true)
    expect(isImageFile(new File(["x"], "unnamed", { type: "image/webp" }))).toBe(true)
    expect(isImageFile(new File(["x"], "IMG_0001.JPG"))).toBe(true)
    expect(isImageFile(new File(["x"], "photo.avif"))).toBe(true)
    expect(isImageFile(new File(["x"], "notes.txt", { type: "text/plain" }))).toBe(false)
    expect(isImageFile(new File(["x"], "report.pdf", { type: "application/pdf" }))).toBe(false)
  })
})

describe("mediaPictures", () => {
  it("collects image media parts in order and maps their part indexes", () => {
    const parts = splitMedia("Look at these\nMEDIA:/tmp/one.jpg\nMEDIA:/tmp/doc.pdf\nMEDIA:/tmp/two.png")
    const { pictures, indexes } = mediaPictures(parts)
    expect(pictures).toEqual([
      { src: "/api/media?path=%2Ftmp%2Fone.jpg", alt: "one.jpg" },
      { src: "/api/media?path=%2Ftmp%2Ftwo.png", alt: "two.png" },
    ])
    expect([...indexes.entries()]).toEqual([
      [1, 0],
      [3, 1],
    ])
  })
})
