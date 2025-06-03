# Script khu1edfi u0111u1ed9ng webhook-gateway trong mu00f4i tru01b0u1eddng phu00e1t triu1ec3n

# Tu1ea1o file .env nu1ebfu chu01b0a tu1ed3n tu1ea1i
if (-not (Test-Path -Path ".env")) {
    Write-Host "Creating .env file from .env.example..."
    Copy-Item -Path ".env.example" -Destination ".env"
}

# Cu00e0i u0111u1eb7t cu00e1c gu00f3i phu1ee5 thuu1ed9c nu1ebfu chu01b0a cu00e0i u0111u1eb7t
if (-not (Test-Path -Path "node_modules")) {
    Write-Host "Installing dependencies..."
    npm install
}

# Khu1edfi u0111u1ed9ng du1ecbch vu1ee5 trong chu1ebf u0111u1ed9 phu00e1t triu1ec3n
Write-Host "Starting webhook-gateway in development mode..."
npm run start:dev
