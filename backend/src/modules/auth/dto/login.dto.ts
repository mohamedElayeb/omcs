import { IsString, MinLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class LoginDto {
    /** Email OR username. Field name kept as `email` for backward compatibility. */
    @ApiProperty({ example: 'owner@omcs.com.ly or owner' })
    @IsString()
    @MinLength(1)
    email: string;

    @ApiProperty({ example: 'Admin123!' })
    @IsString()
    @MinLength(6)
    password: string;
}
