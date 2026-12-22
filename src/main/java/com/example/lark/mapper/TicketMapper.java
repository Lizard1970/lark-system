package com.example.lark.mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.example.lark.entity.Ticket;
import org.apache.ibatis.annotations.Mapper;

@Mapper
public interface TicketMapper extends BaseMapper<Ticket> {
}
