import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query } from '@nestjs/common';
import { CreateRequestDto } from './dto/create-request.dto';
import { FilterRequestsDto } from './dto/filter-requests.dto';
import { RequestsService } from './requests.service';

@Controller()
export class RequestsController {
  constructor(private readonly requestsService: RequestsService) {}

  @Post('request')
  @HttpCode(HttpStatus.CREATED)
  createRequest(@Body() dto: CreateRequestDto) {
    return this.requestsService.createRequest(dto);
  }

  @Get('requests/:id')
  findById(@Param('id') id: string) {
    return this.requestsService.findById(id);
  }

  @Get('requests')
  findAll(@Query() query: FilterRequestsDto) {
    return this.requestsService.findByStatus(query.status);
  }
}
