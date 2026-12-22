package com.example.lark.mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.example.lark.entity.Ticket;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Select;

import java.util.List;
import java.util.Map;

@Mapper
public interface TicketMapper extends BaseMapper<Ticket> {

    /**
     * 未关闭工单按类型聚合。
     *
     * 为什么不用 list() 再在 Java 里 group：那要把全表拉进内存，
     * 数据量一大就 OOM。能让数据库算的就交给数据库，这里只回 6 行。
     */
    @Select("SELECT type, count(*) AS cnt FROM t_ticket "
            + "WHERE status IN ('PENDING', 'PROCESSING') GROUP BY type")
    List<Map<String, Object>> countOpenByType();
}
