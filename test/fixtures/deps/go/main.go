package main

import "fmt"

import (
	"os"
	// "exemplo.com/app/comentado"
	banco "exemplo.com/app/interno/db"
	_ "exemplo.com/app/interno/efeito"
	"exemplo.com/aplicacao/outra"
)

const texto = `
import "exemplo.com/app/comentado"
`
