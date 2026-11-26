import { Prisma } from "../generated/prisma/client.js";
import { prisma } from "../lib/prisma.js";
import type { Book } from "../models/book.js";
import type { CreateBookInput, UpdateBookInput } from "../schemas/bookSchemas.js";

export function getAllBooks(): Promise<Book[]> {
  return prisma.book.findMany({ orderBy: { sequence: "asc" } });
}

export function getBookById(id: string): Promise<Book | null> {
  return prisma.book.findUnique({ where: { id } });
}

export function createBook(input: CreateBookInput): Promise<Book> {
  return prisma.book.create({ data: input });
}

export async function updateBook(id: string, input: UpdateBookInput): Promise<Book | null> {
  try {
    return await prisma.book.update({ where: { id }, data: input });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
      return null;
    }
    throw error;
  }
}

export async function deleteBook(id: string): Promise<boolean> {
  const { count } = await prisma.book.deleteMany({ where: { id } });
  return count === 1;
}
